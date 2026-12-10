import DragonJawIcon from './icons/DragonJawIcon';
import FireIcon from './icons/FireIcon';

// Which mark the app shows. To go back to the campfire: set this to
// 'campfire' and copy docs/brand/logo-campfire-v1.svg over src/app/icon.svg
// (the favicon), which is a static file and doesn't read this switch.
const MARK = 'dragon-jaw' as 'dragon-jaw' | 'campfire';

// Sized in em so the mark scales with whatever heading it sits beside: place
// it inside (or beside, sharing the font size of) the wordmark's text. 1.15em
// keeps it a touch under the height of the lettering.
const Logo = () => {
  const Mark = MARK === 'campfire' ? FireIcon : DragonJawIcon;
  return <Mark width="1.15em" height="1.15em" className="shrink-0" />;
};

export default Logo;
