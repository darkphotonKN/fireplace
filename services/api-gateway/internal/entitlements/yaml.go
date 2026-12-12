package entitlements

import (
	_ "embed"
	"fmt"
	"os"

	"gopkg.in/yaml.v3"
)

// The YAML implementation of Policy (FS-Y3QMN R5–R8, ADR-0024). YAML is a
// time-saving choice for now, not a restriction: callers hold a Policy, so an
// admin panel replaces this file without changing them.

//go:embed roles.yaml
var embeddedPolicy []byte

// PolicyFileEnv names a policy file read instead of the embedded roles.yaml
// when set and non-empty.
const PolicyFileEnv = "ROLE_POLICY_FILE"

// LoadPolicy reads the policy at boot: the file PolicyFileEnv names, else the
// embedded roles.yaml. Any problem fails, naming it (R6): the gateway must not
// start on a policy it can't read whole.
func LoadPolicy() (Policy, error) {
	source, data := "embedded roles.yaml", embeddedPolicy
	if path := os.Getenv(PolicyFileEnv); path != "" {
		source = path
		var err error
		if data, err = os.ReadFile(path); err != nil {
			return nil, fmt.Errorf("role policy %s: %w", source, err)
		}
	}
	p, err := ParsePolicy(data)
	if err != nil {
		return nil, fmt.Errorf("role policy %s: %w", source, err)
	}
	return p, nil
}

// ParsePolicy parses a policy strictly (R6): every role the gateway knows and
// no other, every catalog feature and limit key in each and no other, booleans
// for features, a non-negative integer or `unlimited` for limits, positive
// integers for the guest bounds, and no key it doesn't define, at any level.
func ParsePolicy(data []byte) (Policy, error) {
	var doc yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return nil, err // yaml.v3 errors already read "yaml: …"
	}
	if doc.Kind != yaml.DocumentNode || len(doc.Content) != 1 {
		return nil, fmt.Errorf("yaml: empty document")
	}
	top, err := mapping(doc.Content[0], "policy", []string{"roles", "guests"})
	if err != nil {
		return nil, err
	}

	roleKeys := make([]string, 0, len(Roles))
	for _, r := range Roles {
		roleKeys = append(roleKeys, string(r))
	}
	roles, err := mapping(top["roles"], "roles", roleKeys)
	if err != nil {
		return nil, err
	}

	p := &yamlPolicy{features: map[Role]map[Feature]bool{}, limits: map[Role]map[Allowance]Limit{}}
	for _, r := range Roles {
		if err := p.parseRole(r, roles[string(r)]); err != nil {
			return nil, err
		}
	}
	if p.guests, err = parseGuests(top["guests"]); err != nil {
		return nil, err
	}
	return p, nil
}

type yamlPolicy struct {
	features map[Role]map[Feature]bool
	limits   map[Role]map[Allowance]Limit
	guests   GuestBounds
}

func (p *yamlPolicy) FeatureOn(role Role, feature Feature) bool { return p.features[role][feature] }
func (p *yamlPolicy) Limit(role Role, allowance Allowance) Limit {
	return p.limits[role][allowance]
}
func (p *yamlPolicy) GuestBounds() GuestBounds { return p.guests }

func (p *yamlPolicy) parseRole(r Role, node *yaml.Node) error {
	at := "roles." + string(r)
	fields, err := mapping(node, at, []string{"features", "limits"})
	if err != nil {
		return err
	}

	featureKeys := make([]string, 0, len(features))
	for _, f := range Features() {
		featureKeys = append(featureKeys, string(f))
	}
	fs, err := mapping(fields["features"], at+".features", featureKeys)
	if err != nil {
		return err
	}
	p.features[r] = map[Feature]bool{}
	for key, v := range fs {
		var on bool
		if v.Kind != yaml.ScalarNode || v.ShortTag() != "!!bool" || v.Decode(&on) != nil {
			return fmt.Errorf("%s.features.%s: want true or false, got %q", at, key, v.Value)
		}
		p.features[r][Feature(key)] = on
	}

	limitKeys := make([]string, 0, len(allowances))
	for _, a := range Allowances() {
		limitKeys = append(limitKeys, string(a))
	}
	ls, err := mapping(fields["limits"], at+".limits", limitKeys)
	if err != nil {
		return err
	}
	p.limits[r] = map[Allowance]Limit{}
	for key, v := range ls {
		l, err := parseLimit(v)
		if err != nil {
			return fmt.Errorf("%s.limits.%s: %w", at, key, err)
		}
		p.limits[r][Allowance(key)] = l
	}
	return nil
}

func parseLimit(v *yaml.Node) (Limit, error) {
	if v.Kind == yaml.ScalarNode && v.ShortTag() == "!!str" && v.Value == "unlimited" {
		return Limit{Unlimited: true}, nil
	}
	n, err := integer(v)
	if err != nil || n < 0 {
		return Limit{}, fmt.Errorf("want a non-negative integer or unlimited, got %q", v.Value)
	}
	return Limit{Max: n}, nil
}

func parseGuests(node *yaml.Node) (GuestBounds, error) {
	const perIP, perDay = "max_new_per_ip_per_hour", "max_new_per_day"
	fields, err := mapping(node, "guests", []string{perIP, perDay})
	if err != nil {
		return GuestBounds{}, err
	}
	positive := func(key string) (int, error) {
		n, err := integer(fields[key])
		if err != nil || n <= 0 {
			return 0, fmt.Errorf("guests.%s: want a positive integer, got %q", key, fields[key].Value)
		}
		return n, nil
	}
	var b GuestBounds
	if b.MaxNewPerIPPerHour, err = positive(perIP); err != nil {
		return GuestBounds{}, err
	}
	if b.MaxNewPerDay, err = positive(perDay); err != nil {
		return GuestBounds{}, err
	}
	return b, nil
}

// integer reads v as YAML reads it (0x10, 010, 1_000 included). The tag check
// comes first: Decode would truncate a !!float into an int.
func integer(v *yaml.Node) (int, error) {
	if v.Kind != yaml.ScalarNode || v.ShortTag() != "!!int" {
		return 0, fmt.Errorf("not an integer")
	}
	var n int
	if err := v.Decode(&n); err != nil {
		return 0, err
	}
	return n, nil
}

// mapping reads node at path as a mapping holding exactly keys: a missing,
// unknown or repeated key fails, naming it.
func mapping(node *yaml.Node, path string, keys []string) (map[string]*yaml.Node, error) {
	if node == nil || node.Kind != yaml.MappingNode {
		return nil, fmt.Errorf("%s: want a mapping", path)
	}
	known := map[string]bool{}
	for _, k := range keys {
		known[k] = true
	}
	out := map[string]*yaml.Node{}
	for i := 0; i+1 < len(node.Content); i += 2 {
		key := node.Content[i].Value
		if !known[key] {
			return nil, fmt.Errorf("%s: unknown key %q", path, key)
		}
		if _, dup := out[key]; dup {
			return nil, fmt.Errorf("%s: key %q repeated", path, key)
		}
		out[key] = node.Content[i+1]
	}
	for _, k := range keys {
		if _, ok := out[k]; !ok {
			return nil, fmt.Errorf("%s: missing key %q", path, k)
		}
	}
	return out, nil
}
