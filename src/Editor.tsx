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
export function Editor({ code, change }: { code: string; change: (v: string) => void }) {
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
        cpp(),
        syntaxHighlighting(colors),
        history(),
        bracketMatching(),
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        EditorView.contentAttributes.of({ 'aria-label': 'Arduino sketch', spellcheck: 'false' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onEdit.current(update.state.doc.toString())
        }),
      ],
    })
    view.current = editor
    return () => editor.destroy()
  }, [])
  useEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== code)
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: code } })
  }, [code])
  return <div className="editor" ref={el} />
}
