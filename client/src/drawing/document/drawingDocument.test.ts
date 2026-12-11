import { describe, expect, it } from 'vitest'
import type { BoxShape, Drawing, LineShape, PenShape, Shape, TextShape } from '../model/shape'
import { DEFAULT_STYLE } from '../model/style'
import { parseDrawing, serializeDrawing } from './drawingDocument'

// A stored 2px shape, given 2px explicitly: stored widths read and re-save as stored (FS-KP5R3 R145).
const bottom: Shape = { id: 'a', type: 'rectangle', x: 10, y: 20, width: 30, height: 40, ...DEFAULT_STYLE, strokeWidth: 2 }
const top: Shape = { id: 'b', type: 'rectangle', x: -5.5, y: 0, width: 1, height: 2.25, stroke: '#e03131', fill: '#ffc9c9', strokeWidth: 4, fontSize: 36 }
const ellipse: Shape = { id: 'e', type: 'ellipse', x: 0, y: 0, width: 5, height: 6, stroke: '#1971c2', fill: null, strokeWidth: 1, fontSize: 16 }

const line: LineShape = {
  id: 'l', type: 'line', x1: 0, y1: 0, x2: 50, y2: -10.5, startArrow: false, endArrow: true, stroke: '#2f9e44', strokeWidth: 4, fontSize: 24,
}

const text: TextShape = { id: 't', type: 'text', x: 12.5, y: -3, text: 'Hello', fontSize: 24, width: 58.25, height: 30, stroke: '#1971c2' }

const V3_BOX_FIELDS = ['fill', 'fontSize', 'height', 'id', 'stroke', 'strokeWidth', 'type', 'width', 'x', 'y']
const V3_LINE_FIELDS = ['endArrow', 'fontSize', 'id', 'startArrow', 'stroke', 'strokeWidth', 'type', 'x1', 'x2', 'y1', 'y2']
const TEXT_FIELDS = ['fontSize', 'height', 'id', 'stroke', 'text', 'type', 'width', 'x', 'y']

describe('serializeDrawing', () => {
  it('should write the version 3 document with shapes in z-order, bottom first', () => {
    expect(JSON.parse(serializeDrawing([bottom, top]))).toEqual({ version: 3, shapes: [bottom, top] })
  })

  it('should write exactly the v3 fields of a rectangle or ellipse, and only version and shapes', () => {
    const withExtra = { ...bottom, selected: true, tool: 'rectangle' } as unknown as Shape

    const doc = JSON.parse(serializeDrawing([withExtra, ellipse]))

    expect(Object.keys(doc)).toEqual(['version', 'shapes'])
    expect(Object.keys(doc.shapes[0]).sort()).toEqual(V3_BOX_FIELDS)
    expect(Object.keys(doc.shapes[1]).sort()).toEqual(V3_BOX_FIELDS)
  })

  it('should write exactly the v3 fields of a line, dropping other types\' fields', () => {
    const withExtra = { ...line, fill: '#ffc9c9', width: 3, x: 1, selected: true } as unknown as Shape

    const doc = JSON.parse(serializeDrawing([withExtra]))

    expect(Object.keys(doc.shapes[0]).sort()).toEqual(V3_LINE_FIELDS)
    expect(doc.shapes[0]).toEqual(line)
  })

  it('should write a label on a box or line only when it has one', () => {
    const doc = JSON.parse(serializeDrawing([{ ...bottom, label: 'Box' }, { ...line, label: 'Edge' }, top]))

    expect(Object.keys(doc.shapes[0]).sort()).toEqual([...V3_BOX_FIELDS, 'label'].sort())
    expect(doc.shapes[0].label).toBe('Box')
    expect(Object.keys(doc.shapes[1]).sort()).toEqual([...V3_LINE_FIELDS, 'label'].sort())
    expect(doc.shapes[1].label).toBe('Edge')
    expect(doc.shapes[2]).not.toHaveProperty('label')
  })

  it('should write exactly the fields of a text, never a label, including its measured width and height', () => {
    const withExtra = { ...text, fill: '#ffc9c9', strokeWidth: 4, x1: 0, label: 'no', selected: true } as unknown as Shape

    const doc = JSON.parse(serializeDrawing([withExtra]))

    expect(Object.keys(doc.shapes[0]).sort()).toEqual(TEXT_FIELDS)
    expect(doc.shapes[0]).toEqual(text)
  })

  it('should write fontSize as a px number', () => {
    const doc = JSON.parse(serializeDrawing([{ ...text, fontSize: 16 }, { ...text, id: 'u', fontSize: 36 }]))

    expect(doc.shapes.map((shape: TextShape) => shape.fontSize)).toEqual([16, 36])
  })

  it('should write an empty drawing as the valid empty v3 document', () => {
    expect(serializeDrawing([])).toBe('{"version":3,"shapes":[]}')
  })
})

/** A v3 document holding `shapes` verbatim, so tests can store shapes the serializer never writes. */
const doc = (...shapes: unknown[]) => JSON.stringify({ version: 3, shapes })

describe('parseDrawing', () => {
  it.each<[string, Drawing]>([
    ['empty', []],
    ['one rectangle', [bottom]],
    ['one ellipse', [ellipse]],
    ['several mixed', [bottom, ellipse, top, { ...bottom, id: 'c', x: 99 }]],
    ['fill null and a colour fill', [bottom, top]],
    ['one line', [line]],
    [
      'lines with each arrow combination, mixed in order with boxes',
      [
        { ...line, id: 'l1', startArrow: false, endArrow: false },
        bottom,
        { ...line, id: 'l2', startArrow: true, endArrow: false },
        ellipse,
        { ...line, id: 'l3', startArrow: false, endArrow: true },
        top,
        { ...line, id: 'l4', startArrow: true, endArrow: true },
      ],
    ],
    ['one text', [text]],
    [
      'mix of all four types, with text holding a newline and a control character',
      [
        { ...text, id: 't1', text: 'two\nlines' },
        bottom,
        line,
        { ...text, id: 't2', text: 'bell\u0007 tab\t nul\u0000' },
        ellipse,
      ],
    ],
  ])('should round-trip a %s drawing, preserving order and fields', (_, drawing) => {
    expect(parseDrawing(serializeDrawing(drawing))).toEqual({ kind: 'ok', shapes: drawing })
  })

  const labels: [string, string][] = [
    ['a word', 'Start'],
    ['spaces inside', 'two words here'],
    ['newlines', 'first\nsecond\n\nfourth'],
    ['leading and trailing whitespace', '  padded \n '],
    ['only newlines and spaces', '\n \n'],
  ]
  it.each<[string, Shape]>([
    ['rectangle without a label', bottom],
    ['ellipse without a label', ellipse],
    ['line without a label', line],
    ['arrow without a label', { ...line, startArrow: true }],
    ...labels.flatMap(([name, label]): [string, Shape][] => [
      [`rectangle labelled with ${name}`, { ...top, label }],
      [`ellipse labelled with ${name}`, { ...ellipse, label }],
      [`line labelled with ${name}`, { ...line, label }],
    ]),
  ])('should round-trip a v3 %s, keeping the label exactly as typed', (_, shape) => {
    const drawing = [text, shape, { ...bottom, id: 'z' }]

    expect(parseDrawing(serializeDrawing(drawing))).toEqual({ kind: 'ok', shapes: drawing })
  })

  it.each<[string, string | null | undefined]>([
    ['null', null],
    ['undefined', undefined],
    ['an empty string', ''],
  ])('should report an absent document (%s) as missing, not unreadable', (_, raw) => {
    expect(parseDrawing(raw)).toEqual({ kind: 'missing' })
  })

  it('should read a stored empty v3 drawing as a valid empty drawing', () => {
    expect(parseDrawing('{ "version": 3, "shapes": [] }')).toEqual({ kind: 'ok', shapes: [] })
  })

  const without = (field: keyof BoxShape) => Object.fromEntries(Object.entries(bottom).filter(([key]) => key !== field))

  it.each<[string, string]>([
    ['not JSON', 'not json'],
    ['JSON null', 'null'],
    ['a number', '42'],
    ['an array', '[]'],
    ['shapes missing', '{"version":3}'],
    ['shapes not an array', '{"version":3,"shapes":{}}'],
    ['a shape that is not an object', doc(null)],
    ...(['id', 'type', 'x', 'y', 'width', 'height', 'stroke', 'fill', 'strokeWidth', 'fontSize'] as const).map(
      (field): [string, string] => [`a shape missing ${field}`, doc(without(field))],
    ),
    ['an unknown type', doc({ ...bottom, type: 'triangle' })],
    ['a non-number x', doc({ ...bottom, x: '10' })],
    ['a non-number y', doc({ ...bottom, y: null })],
    ['a non-finite x', doc(bottom).replace('"x":10', '"x":1e999')],
    ['a non-finite width', doc(bottom).replace('"width":30', '"width":-1e999')],
    ['a zero width', doc({ ...bottom, width: 0 })],
    ['a negative height', doc({ ...bottom, height: -2 })],
    ['an empty id', doc({ ...bottom, id: '' })],
    ['a non-string id', doc({ ...bottom, id: 7 })],
    ['a named stroke colour', doc({ ...bottom, stroke: 'red' })],
    ['a short-hex stroke', doc({ ...bottom, stroke: '#fff' })],
    ['a non-hex stroke', doc({ ...bottom, stroke: '#12345g' })],
    ['a stroke without #', doc({ ...bottom, stroke: '1e1e1e' })],
    ['a numeric stroke', doc({ ...bottom, stroke: 0x1e1e1e })],
    ['a long-hex stroke', doc({ ...bottom, stroke: '#1e1e1e1' })],
    ['a fill that is not a colour', doc({ ...bottom, fill: 'none' })],
    ['a fill of false', doc({ ...bottom, fill: false })],
    ['a zero strokeWidth', doc({ ...bottom, strokeWidth: 0 })],
    ['a negative strokeWidth', doc({ ...bottom, strokeWidth: -1 })],
    ['a non-finite strokeWidth', doc(bottom).replace('"strokeWidth":2', '"strokeWidth":1e999')],
    ['a string strokeWidth', doc({ ...bottom, strokeWidth: '2' })],
    ['a null strokeWidth', doc({ ...bottom, strokeWidth: null })],
    ['duplicate ids', doc(bottom, { ...top, id: bottom.id })],
    ['duplicate ids across types', doc(bottom, { ...ellipse, id: bottom.id })],
  ])('should report %s as unreadable without throwing', (_, raw) => {
    expect(parseDrawing(raw)).toEqual({ kind: 'unreadable' })
  })

  describe('font size and label on a box or line', () => {
    const badFields: [string, Record<string, unknown>][] = [
      ['a zero fontSize', { fontSize: 0 }],
      ['a negative fontSize', { fontSize: -16 }],
      ['a null fontSize', { fontSize: null }],
      ['a string fontSize', { fontSize: '24' }],
      ['a size-name fontSize', { fontSize: 'M' }],
      ['an empty label', { label: '' }],
      ['a numeric label', { label: 42 }],
      ['a null label', { label: null }],
      ['an array label', { label: ['Box'] }],
    ]

    it.each<[string, string]>([
      ...badFields.flatMap(([name, fields]): [string, string][] => [
        [`a rectangle with ${name}`, doc({ ...bottom, ...fields })],
        [`an ellipse with ${name}`, doc({ ...ellipse, ...fields })],
        [`a line with ${name}`, doc({ ...line, ...fields })],
      ]),
      ['a non-finite box fontSize', doc(bottom).replace(`"fontSize":${bottom.fontSize}`, '"fontSize":1e999')],
      ['a non-finite line fontSize', doc(line).replace('"fontSize":24', '"fontSize":-1e999')],
      ['one bad label among valid labelled shapes', doc({ ...bottom, label: 'ok' }, { ...line, label: '' }, top)],
    ])('should report %s as unreadable as a whole', (_, raw) => {
      expect(parseDrawing(raw)).toEqual({ kind: 'unreadable' })
    })

    it('should load an off-choice fontSize of 20 on a box and a line as stored, and write it back unchanged', () => {
      const raw = doc({ ...bottom, fontSize: 20 }, { ...line, fontSize: 20, label: 'x' })

      const parsed = parseDrawing(raw)

      expect(parsed).toEqual({ kind: 'ok', shapes: [{ ...bottom, fontSize: 20 }, { ...line, fontSize: 20, label: 'x' }] })
      if (parsed.kind !== 'ok') throw new Error('expected ok')
      expect(serializeDrawing(parsed.shapes)).toBe(raw)
    })

    it('should load a label over 200 characters cut to its first 200, keeping one of 200 whole', () => {
      const raw = doc({ ...bottom, label: 'b'.repeat(250) }, { ...line, label: '😀'.repeat(201) }, { ...ellipse, label: 'e'.repeat(200) })

      expect(parseDrawing(raw)).toEqual({
        kind: 'ok',
        shapes: [{ ...bottom, label: 'b'.repeat(200) }, { ...line, label: '😀'.repeat(200) }, { ...ellipse, label: 'e'.repeat(200) }],
      })
    })

    it('should ignore a label on a text as an extra field', () => {
      expect(parseDrawing(doc({ ...text, label: 'no' }))).toEqual({ kind: 'ok', shapes: [text] })
    })
  })

  it.each<[string, string]>([
    ['version missing', '{"shapes":[]}'],
    ['version 0', '{"version":0,"shapes":[]}'],
    ['version 1', '{"version":1,"shapes":[]}'],
    ['version 2', '{"version":2,"shapes":[]}'],
    ['version 4', '{"version":4,"shapes":[]}'],
    ['version "1"', '{"version":"1","shapes":[]}'],
    ['version "2"', '{"version":"2","shapes":[]}'],
    ['version "3"', '{"version":"3","shapes":[]}'],
  ])('should report %s as unreadable', (_, raw) => {
    expect(parseDrawing(raw)).toEqual({ kind: 'unreadable' })
  })

  it('should reject the whole document when one shape among valid ones is invalid', () => {
    expect(parseDrawing(doc(bottom, { ...ellipse, width: 0 }, top))).toEqual({ kind: 'unreadable' })
  })

  describe('a line', () => {
    const lineWithout = (field: keyof LineShape) =>
      Object.fromEntries(Object.entries(line).filter(([key]) => key !== field))

    it.each<[string, string]>([
      ...(['id', 'type', 'x1', 'y1', 'x2', 'y2', 'startArrow', 'endArrow', 'stroke', 'strokeWidth', 'fontSize'] as const).map(
        (field): [string, string] => [`missing ${field}`, doc(lineWithout(field))],
      ),
      ['an empty id', doc({ ...line, id: '' })],
      ['a non-string id', doc({ ...line, id: 3 })],
      ['a non-number x1', doc({ ...line, x1: '0' })],
      ['a null y1', doc({ ...line, y1: null })],
      ['a non-number x2', doc({ ...line, x2: true })],
      ['a non-finite y2', doc(line).replace('"y2":-10.5', '"y2":-1e999')],
      ['a non-finite x2', doc(line).replace('"x2":50', '"x2":1e999')],
      ['a string startArrow', doc({ ...line, startArrow: 'true' })],
      ['a numeric endArrow', doc({ ...line, endArrow: 1 })],
      ['a null startArrow', doc({ ...line, startArrow: null })],
      ['a named stroke colour', doc({ ...line, stroke: 'green' })],
      ['a short-hex stroke', doc({ ...line, stroke: '#fff' })],
      ['a non-hex stroke', doc({ ...line, stroke: '#12345g' })],
      ['a stroke without #', doc({ ...line, stroke: '2f9e44' })],
      ['a numeric stroke', doc({ ...line, stroke: 0x2f9e44 })],
      ['a zero strokeWidth', doc({ ...line, strokeWidth: 0 })],
      ['a negative strokeWidth', doc({ ...line, strokeWidth: -2 })],
      ['a non-finite strokeWidth', doc(line).replace('"strokeWidth":4', '"strokeWidth":1e999')],
      ['a string strokeWidth', doc({ ...line, strokeWidth: '4' })],
      ['an id shared with a rectangle', doc(bottom, { ...line, id: bottom.id })],
    ])('should report a line with %s as unreadable', (_, raw) => {
      expect(parseDrawing(raw)).toEqual({ kind: 'unreadable' })
    })

    it('should load a zero-length line', () => {
      const point = { ...line, x1: 7, y1: 7, x2: 7, y2: 7 }

      expect(parseDrawing(doc(bottom, point))).toEqual({ kind: 'ok', shapes: [bottom, point] })
    })

    it('should load an off-choice strokeWidth and upper-case stroke and write them back unchanged', () => {
      const raw = doc({ ...line, stroke: '#2F9E44', strokeWidth: 0.5 })

      const parsed = parseDrawing(raw)

      if (parsed.kind !== 'ok') throw new Error('expected ok')
      expect(serializeDrawing(parsed.shapes)).toBe(raw)
    })

    it('should reject the whole document when one line among valid rectangles is invalid', () => {
      expect(parseDrawing(doc(bottom, { ...line, startArrow: 'yes' }, top))).toEqual({ kind: 'unreadable' })
    })

    it('should ignore extra fields on a line, including other types\' fields, so the next save omits them', () => {
      const parsed = parseDrawing(doc({ ...line, fill: '#ffc9c9', width: 10, height: 10, x: 1, y: 2, selected: true }))

      expect(parsed).toEqual({ kind: 'ok', shapes: [line] })
      if (parsed.kind !== 'ok') throw new Error('expected ok')
      expect(JSON.parse(serializeDrawing(parsed.shapes)).shapes[0]).toEqual(line)
    })

    describe('bent', () => {
      it('should write a non-zero bend right after endArrow and read it back the same', () => {
        const bent = { ...line, bend: -12.5 }

        const raw = serializeDrawing([bent])

        expect(Object.keys(JSON.parse(raw).shapes[0])).toEqual([
          'id', 'type', 'x1', 'y1', 'x2', 'y2', 'startArrow', 'endArrow', 'bend', 'stroke', 'strokeWidth', 'fontSize',
        ])
        expect(parseDrawing(raw)).toEqual({ kind: 'ok', shapes: [bent] })
      })

      it('should write no bend for a straight line, so a drawing without bends serializes as before', () => {
        expect(serializeDrawing([{ ...line, bend: 0 }, bottom])).toBe(serializeDrawing([line, bottom]))
      })

      it('should read a bend of 0 as straight, dropping it', () => {
        const parsed = parseDrawing(doc({ ...line, bend: 0 }))

        expect(parsed).toEqual({ kind: 'ok', shapes: [line] })
        if (parsed.kind !== 'ok') throw new Error('expected ok')
        expect('bend' in parsed.shapes[0]).toBe(false)
      })

      it.each<[string, string]>([
        ['a string bend', doc({ ...line, bend: 'x' })],
        ['a null bend', doc({ ...line, bend: null })],
        ['a non-finite bend', doc({ ...line, bend: 3 }).replace('"bend":3', '"bend":1e999')],
      ])('should report a line with %s as unreadable', (_, raw) => {
        expect(parseDrawing(raw)).toEqual({ kind: 'unreadable' })
      })
    })

    describe('bound (FS-KP5R3 R179)', () => {
      const bound: LineShape = { ...line, bend: 3, startBind: 'a', endBind: 'e' }

      it('should write each bind after bend and before stroke, and read a bound line back the same', () => {
        const raw = serializeDrawing([bottom, ellipse, bound])

        expect(Object.keys(JSON.parse(raw).shapes[2])).toEqual([
          'id', 'type', 'x1', 'y1', 'x2', 'y2', 'startArrow', 'endArrow', 'bend', 'startBind', 'endBind', 'stroke', 'strokeWidth', 'fontSize',
        ])
        expect(parseDrawing(raw)).toEqual({ kind: 'ok', shapes: [bottom, ellipse, bound] })
        // Read as stored, never re-aimed at the boxes' centres.
        const parsed = parseDrawing(raw)
        if (parsed.kind !== 'ok') throw new Error('expected ok')
        expect(serializeDrawing(parsed.shapes)).toBe(raw)
      })

      it('should write no bind on a free line, so a drawing without binds serializes as before', () => {
        const raw = doc(bottom, line)
        expect(serializeDrawing([bottom, line])).toBe(raw)
      })

      it.each<[string, string]>([
        ['a number startBind', doc(bottom, { ...line, startBind: 5 })],
        ['an empty startBind', doc(bottom, { ...line, startBind: '' })],
        ['a null endBind', doc(bottom, { ...line, endBind: null })],
      ])('should report a line with %s as unreadable', (_, raw) => {
        expect(parseDrawing(raw)).toEqual({ kind: 'unreadable' })
      })

      it.each<[string, Record<string, unknown>]>([
        ['a missing id', { startBind: 'nobody' }],
        ['a text', { startBind: 't' }],
        ['another line', { startBind: 'm' }],
        ['itself', { endBind: 'l' }],
      ])('should drop a bind to %s, leaving the end free at its stored point', (_, binds) => {
        const other: LineShape = { ...line, id: 'm' }
        const parsed = parseDrawing(doc(text, other, { ...line, ...binds }))

        expect(parsed).toEqual({ kind: 'ok', shapes: [text, other, line] })
        if (parsed.kind !== 'ok') throw new Error('expected ok')
        expect(Object.keys(parsed.shapes[2])).toEqual(Object.keys(line))
      })

      it('should drop an endBind naming the startBind’s box, keeping the startBind, the font and the Label', () => {
        const parsed = parseDrawing(doc(bottom, { ...line, startBind: 'a', endBind: 'a', label: 'x', font: 'hand' }))

        expect(parsed).toEqual({ kind: 'ok', shapes: [bottom, { ...line, startBind: 'a', label: 'x', font: 'hand' }] })
      })

      it('should ignore a bind on a box or a text and not write it', () => {
        const parsed = parseDrawing(doc({ ...bottom, startBind: 'e', endBind: 5 }, ellipse, { ...text, startBind: 'a' }))

        expect(parsed).toEqual({ kind: 'ok', shapes: [bottom, ellipse, text] })
        if (parsed.kind !== 'ok') throw new Error('expected ok')
        expect(serializeDrawing(parsed.shapes)).toBe(doc(bottom, ellipse, text))
      })
    })
  })

  describe('a text', () => {
    const textWithout = (field: keyof TextShape) =>
      Object.fromEntries(Object.entries(text).filter(([key]) => key !== field))

    it.each<[string, string]>([
      ...(['id', 'type', 'x', 'y', 'text', 'fontSize', 'width', 'height', 'stroke'] as const).map(
        (field): [string, string] => [`missing ${field}`, doc(textWithout(field))],
      ),
      ['an empty id', doc({ ...text, id: '' })],
      ['a non-string id', doc({ ...text, id: 9 })],
      ['an empty text', doc({ ...text, text: '' })],
      ['a numeric text', doc({ ...text, text: 42 })],
      ['a null text', doc({ ...text, text: null })],
      ['an array text', doc({ ...text, text: ['Hello'] })],
      ['a non-number x', doc({ ...text, x: '12.5' })],
      ['a null y', doc({ ...text, y: null })],
      ['a non-finite x', doc(text).replace('"x":12.5', '"x":1e999')],
      ['a non-finite y', doc(text).replace('"y":-3', '"y":-1e999')],
      ['a negative width', doc({ ...text, width: -1 })],
      ['a negative height', doc({ ...text, height: -0.5 })],
      ['a non-finite width', doc(text).replace('"width":58.25', '"width":1e999')],
      ['a non-finite height', doc(text).replace('"height":30', '"height":-1e999')],
      ['a string width', doc({ ...text, width: '58' })],
      ['a named stroke colour', doc({ ...text, stroke: 'blue' })],
      ['a short-hex stroke', doc({ ...text, stroke: '#fff' })],
      ['a non-hex stroke', doc({ ...text, stroke: '#12345g' })],
      ['a stroke without #', doc({ ...text, stroke: '1971c2' })],
      ['a numeric stroke', doc({ ...text, stroke: 0x1971c2 })],
      ['a zero fontSize', doc({ ...text, fontSize: 0 })],
      ['a negative fontSize', doc({ ...text, fontSize: -16 })],
      ['a non-finite fontSize', doc(text).replace('"fontSize":24', '"fontSize":1e999')],
      ['a string fontSize', doc({ ...text, fontSize: '24' })],
      ['a size-name fontSize', doc({ ...text, fontSize: 'M' })],
      ['a null fontSize', doc({ ...text, fontSize: null })],
      ['an id shared with a rectangle', doc(bottom, { ...text, id: bottom.id })],
      ['an id shared with a line', doc(line, { ...text, id: line.id })],
    ])('should report a text with %s as unreadable', (_, raw) => {
      expect(parseDrawing(raw)).toEqual({ kind: 'unreadable' })
    })

    it('should load an off-choice fontSize of 20 and write it back unchanged', () => {
      const raw = doc({ ...text, fontSize: 20 })

      const parsed = parseDrawing(raw)

      expect(parsed).toEqual({ kind: 'ok', shapes: [{ ...text, fontSize: 20 }] })
      if (parsed.kind !== 'ok') throw new Error('expected ok')
      expect(serializeDrawing(parsed.shapes)).toBe(raw)
    })

    it('should load an upper-case stroke and write it back unchanged', () => {
      const raw = doc({ ...text, stroke: '#1971C2' })

      const parsed = parseDrawing(raw)

      if (parsed.kind !== 'ok') throw new Error('expected ok')
      expect(serializeDrawing(parsed.shapes)).toBe(raw)
    })

    it('should load a text with width and height 0', () => {
      const empty = { ...text, width: 0, height: 0 }

      expect(parseDrawing(doc(empty))).toEqual({ kind: 'ok', shapes: [empty] })
    })

    it('should load very long text with no length cap', () => {
      const long = { ...text, text: 'x'.repeat(100_000) }

      expect(parseDrawing(doc(long))).toEqual({ kind: 'ok', shapes: [long] })
    })

    it('should reject the whole document when one text among valid shapes is invalid', () => {
      expect(parseDrawing(doc(bottom, line, { ...text, text: '' }, top))).toEqual({ kind: 'unreadable' })
    })

    it('should ignore extra fields on a text, including other types\' fields, so the next save omits them', () => {
      const parsed = parseDrawing(doc({ ...text, fill: '#ffc9c9', strokeWidth: 2, x1: 0, startArrow: true, selected: true }))

      expect(parsed).toEqual({ kind: 'ok', shapes: [text] })
      if (parsed.kind !== 'ok') throw new Error('expected ok')
      expect(JSON.parse(serializeDrawing(parsed.shapes)).shapes[0]).toEqual(text)
    })

  })

  it('should load an off-palette colour', () => {
    const offPalette = { ...bottom, stroke: '#123456', fill: '#abcdef' }

    expect(parseDrawing(doc(offPalette))).toEqual({ kind: 'ok', shapes: [offPalette] })
  })

  it.each<[string, Partial<Shape>]>([
    ['an upper-case colour', { stroke: '#1E1E1E', fill: '#FFC9C9' }],
    ['a mixed-case colour', { stroke: '#aBcDeF' }],
    ['an off-choice strokeWidth of 3', { strokeWidth: 3 }],
    ['an off-choice strokeWidth of 0.5', { strokeWidth: 0.5 }],
  ])('should load %s and write it back unchanged', (_, style) => {
    const raw = doc({ ...bottom, ...style })

    const parsed = parseDrawing(raw)

    expect(parsed).toEqual({ kind: 'ok', shapes: [{ ...bottom, ...style }] })
    if (parsed.kind !== 'ok') throw new Error('expected ok')
    expect(serializeDrawing(parsed.shapes)).toBe(raw)
  })

  it('should ignore extra shape fields on load so the next save omits them', () => {
    const parsed = parseDrawing(doc({ ...bottom, selected: true, color: 'red', x1: 4, startArrow: true }))

    expect(parsed).toEqual({ kind: 'ok', shapes: [bottom] })
    if (parsed.kind !== 'ok') throw new Error('expected ok')
    expect(JSON.parse(serializeDrawing(parsed.shapes)).shapes[0]).toEqual(bottom)
  })

  it('should ignore document-level extra fields such as a current style', () => {
    const raw = JSON.stringify({ version: 3, shapes: [bottom], currentStyle: DEFAULT_STYLE })

    const parsed = parseDrawing(raw)

    if (parsed.kind !== 'ok') throw new Error('expected ok')
    expect(Object.keys(JSON.parse(serializeDrawing(parsed.shapes)))).toEqual(['version', 'shapes'])
  })
})

describe('a font on a shape (FS-KP5R3 R105)', () => {
  const shapes: Shape[] = [bottom, line, text]
  const stored = (font: unknown) => JSON.stringify({ version: 3, shapes: shapes.map((shape) => ({ ...shape, font })) })

  it('should write a Plain drawing with no font key, the same string as before fonts', () => {
    const plain = serializeDrawing(shapes)

    expect(plain).not.toContain('"font"')
    expect(serializeDrawing([{ ...bottom, font: 'plain' }, { ...line, font: 'plain' }, { ...text, font: 'plain' }])).toBe(plain)
  })

  it('should read and write back a Fireplace or Hand face on a box, a line and a text', () => {
    for (const font of ['fireplace', 'hand'] as const) {
      const parsed = parseDrawing(stored(font))

      if (parsed.kind !== 'ok') throw new Error(`expected ${font} to read`)
      const fontOfShape = (shape: Shape) => ('font' in shape ? shape.font : undefined)
      expect(parsed.shapes.map(fontOfShape)).toEqual([font, font, font])
      expect(JSON.parse(serializeDrawing(parsed.shapes)).shapes.map(fontOfShape)).toEqual([font, font, font])
    }
  })

  it('should read "plain" as Plain and write it without the key', () => {
    const parsed = parseDrawing(stored('plain'))

    if (parsed.kind !== 'ok') throw new Error('expected ok')
    expect(serializeDrawing(parsed.shapes)).toBe(serializeDrawing(shapes))
  })

  it.each([['comic'], [''], [null], [3], ['Hand']])('should make the whole document unreadable for a font of %j', (font) => {
    expect(parseDrawing(stored(font))).toEqual({ kind: 'unreadable' })
  })
})

describe("a rectangle's corners (FS-KP5R3 R134)", () => {
  const stored = (shapes: object[]) => JSON.stringify({ version: 3, shapes })

  it('should write a drawing of Round rectangles, existing ones included, with no corners key: the same string as before', () => {
    const existing = stored([bottom, ellipse])

    const parsed = parseDrawing(existing)

    if (parsed.kind !== 'ok') throw new Error('expected ok')
    expect(parsed.shapes[0]).not.toHaveProperty('corners')
    expect(serializeDrawing(parsed.shapes)).toBe(existing)
    expect(serializeDrawing([{ ...bottom, corners: 'round' }, ellipse])).toBe(existing)
  })

  it('should write Sharp and Rounder after fontSize and before label, and read each back the same', () => {
    const sharp: BoxShape = { ...bottom, corners: 'sharp' }
    const rounder: BoxShape = { ...bottom, id: 'c', corners: 'rounder', label: 'Plan' }

    const raw = serializeDrawing([sharp, rounder])

    expect(Object.keys(JSON.parse(raw).shapes[1])).toEqual([
      'id', 'type', 'x', 'y', 'width', 'height', 'stroke', 'fill', 'strokeWidth', 'fontSize', 'corners', 'label',
    ])
    expect(raw).toContain('"corners":"sharp"')
    expect(raw).toContain('"corners":"rounder"')
    expect(parseDrawing(raw)).toEqual({ kind: 'ok', shapes: [sharp, rounder] })
  })

  it('should read "round" on a rectangle as Round and write it without the key', () => {
    const parsed = parseDrawing(stored([{ ...bottom, corners: 'round' }]))

    expect(parsed).toEqual({ kind: 'ok', shapes: [bottom] })
  })

  it.each([['oval'], ['Sharp'], [''], [null], [8]])('should make the whole document unreadable for a rectangle corners of %j', (corners) => {
    expect(parseDrawing(stored([ellipse, { ...bottom, corners }]))).toEqual({ kind: 'unreadable' })
  })

  it('should ignore corners on an ellipse, a line and a text, even an unknown value, so the next save omits them', () => {
    const parsed = parseDrawing(stored([
      { ...ellipse, corners: 'sharp' },
      { ...line, corners: 'rounder' },
      { ...text, corners: 'oval' },
    ]))

    expect(parsed).toEqual({ kind: 'ok', shapes: [ellipse, line, text] })
    expect(serializeDrawing([{ ...ellipse, corners: 'sharp' }])).toBe(serializeDrawing([ellipse]))
  })
})

describe('a Pen stroke (FS-KP5R3 R190)', () => {
  const stroke: PenShape = { id: 'p', type: 'pen', points: [0, 0, 10.5, -3.2, 20, 4], stroke: '#E07A5F', strokeWidth: 2 }
  const stored = (shapes: unknown[]) => JSON.stringify({ version: 3, shapes })

  it('should write exactly id, type, points, stroke and strokeWidth, in that order, and read it back the same', () => {
    const written = serializeDrawing([bottom, stroke])

    expect(written).toContain('{"id":"p","type":"pen","points":[0,0,10.5,-3.2,20,4],"stroke":"#E07A5F","strokeWidth":2}')
    expect(parseDrawing(written)).toEqual({ kind: 'ok', shapes: [bottom, stroke] })
  })

  it('should write a drawing without strokes to the same string as before', () => {
    expect(serializeDrawing([bottom, line, text])).toBe(
      '{"version":3,"shapes":[' +
        '{"id":"a","type":"rectangle","x":10,"y":20,"width":30,"height":40,"stroke":"#2B211C","fill":null,"strokeWidth":2,"fontSize":16},' +
        '{"id":"l","type":"line","x1":0,"y1":0,"x2":50,"y2":-10.5,"startArrow":false,"endArrow":true,"stroke":"#2f9e44","strokeWidth":4,"fontSize":24},' +
        '{"id":"t","type":"text","x":12.5,"y":-3,"text":"Hello","fontSize":24,"width":58.25,"height":30,"stroke":"#1971c2"}]}',
    )
  })

  it('should read a one-point dot, and points as stored, unrounded', () => {
    const dot = { ...stroke, points: [1.23456, -7] }

    expect(parseDrawing(stored([dot]))).toEqual({ kind: 'ok', shapes: [dot] })
  })

  it('should ignore any other key on a stroke, unvalidated, so the next save omits it', () => {
    const extras = { fill: '#F2A98A', label: '', font: 'comic', fontSize: -1, corners: 'oval', startBind: 7, x: 'nope' }

    const parsed = parseDrawing(stored([{ ...stroke, ...extras }]))

    expect(parsed).toEqual({ kind: 'ok', shapes: [stroke] })
    expect(serializeDrawing([{ ...stroke, ...extras } as unknown as Shape])).toBe(serializeDrawing([stroke]))
  })

  it.each<[string, Record<string, unknown>]>([
    ['odd-length points', { points: [0, 0, 1] }],
    ['empty points', { points: [] }],
    ['non-numeric points', { points: [0, '1'] }],
    ['a null among the points', { points: [0, null] }],
    ['points not an array', { points: '0,0' }],
    ['no points', { points: undefined }],
    ['a bad colour', { stroke: 'red' }],
    ['a zero width', { strokeWidth: 0 }],
    ['a negative width', { strokeWidth: -2 }],
    ['an empty id', { id: '' }],
  ])('should make the whole document unreadable for a stroke with %s', (_, change) => {
    expect(parseDrawing(stored([bottom, { ...stroke, ...change }]))).toEqual({ kind: 'unreadable' })
  })
})
