import { python } from '@codemirror/lang-python'
import { autocompletion, completeFromList, snippetCompletion } from '@codemirror/autocomplete'
import { search, searchKeymap } from '@codemirror/search'
import type { Target } from './hardware'
import { useEffect, useRef } from 'react'
import { EditorView, keymap, lineNumbers, highlightSpecialChars } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, syntaxHighlighting, bracketMatching } from '@codemirror/language'
import { cpp } from '@codemirror/lang-cpp'
import { tags as t } from '@lezer/highlight'
const colors = HighlightStyle.define([
  { tag: t.comment, color: '#197333' },
  { tag: [t.keyword, t.typeName, t.modifier, t.bool, t.definitionKeyword], color: '#223ee6' },
  { tag: [t.number, t.string], color: '#006fbc' },
  {
    tag: [t.function(t.variableName), t.function(t.definition(t.variableName)), t.propertyName],
    color: '#a24905',
  },
  { tag: t.operator, color: '#4b5159' },
])
export function Editor({
  code,
  py,
  change,
  target,
  jump,
}: {
  py: boolean
  target: Target
  jump?: { line: number; column?: number; length?: number }
  code: string
  change: (v: string) => void
}) {
  const el = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | null>(null),
    onEdit = useRef(change)
  onEdit.current = change
  useEffect(() => {
    const editor = new EditorView({
      parent: el.current!,
      doc: code,
      extensions: [
        lineNumbers(),
        highlightSpecialChars(),
        py ? python() : cpp(),
        search({ top: true }),
        autocompletion({
          override: [
            completeFromList(
              py
                ? ['Pin', 'ADC', 'PWM', 'sleep_ms', 'print', 'import', 'while', 'await', 'True', 'False']
                : [
                    ...[
                      'INPUT',
                      'INPUT_PULLUP',
                      'OUTPUT',
                      'HIGH',
                      'LOW',
                      'SDA',
                      'SCL',
                      'millis',
                      'micros',
                      'analogRead',
                      'digitalRead',
                      'Serial',
                      'Wire',
                      'pulseIn',
                      ...(target === 'uno'
                        ? ['LED_BUILTIN', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5']
                        : ['A0', 'A3', 'A4', 'A5', 'A6', 'A7']),
                    ],
                    ...[
                      'pinMode(${pin}, ${OUTPUT});',
                      'digitalWrite(${pin}, ${HIGH});',
                      'analogWrite(${pin}, ${128});',
                      'delay(${100});',
                      'Serial.println(${value});',
                      'Serial.begin(${9600});',
                      'simBreak();',
                    ].map((text) =>
                      snippetCompletion(text, {
                        label: text.split('(')[0],
                        type: 'function',
                        detail: target === 'uno' ? 'Uno' : 'ESP32',
                      }),
                    ),
                  ],
            ),
          ],
        }),

        syntaxHighlighting(colors),
        history(),
        bracketMatching(),
        keymap.of([indentWithTab, ...searchKeymap, ...defaultKeymap, ...historyKeymap]),
        EditorView.contentAttributes.of({
          'aria-label': py ? 'MicroPython program' : 'Arduino sketch',
          spellcheck: 'false',
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onEdit.current(update.state.doc.toString())
        }),
      ],
    })
    view.current = editor
    return () => editor.destroy()
  }, [target, py])
  useEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== code)
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: code } })
  }, [code])
  useEffect(() => {
    const editor = view.current
    if (!jump || !editor) return
    const line = editor.state.doc.line(Math.min(editor.state.doc.lines, Math.max(1, jump.line)))
    const anchor = Math.min(line.to, line.from + (jump.column ?? 0))
    const head = Math.min(line.to, anchor + (jump.length ?? line.length))
    editor.dispatch({ selection: { anchor, head }, scrollIntoView: true })
    editor.focus()
  }, [jump])
  return <div className="editor" ref={el} />
}
