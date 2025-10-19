import {
  DecorationOptions,
  DecorationRangeBehavior,
  Disposable,
  FoldingRange,
  FoldingRangeKind,
  OverviewRulerLane,
  Position,
  Range,
  TextDocument,
  TextDocumentChangeEvent,
  TextEditor,
  TextEditorDecorationType,
  ThemeColor,
  window,
  workspace,
} from 'vscode'
import MarkMetadata from './types/mark-metadata'
import MARK_PATTERN from './lib/regex'
import { ACTIVATION_LANGUAGES, CONFIG_NAMESPACE } from './lib/constants'

export default class CodemarkService implements Disposable {
  // MARK: - Properties
  dualBorderDecoration: TextEditorDecorationType | undefined
  topBorderDecoration: TextEditorDecorationType | undefined
  bottomBorderDecoration: TextEditorDecorationType | undefined
  labelDecoration: TextEditorDecorationType | undefined
  isEnabled = true

  constructor() {}
  
  // MARK: - Methods
  parse(text: string): MarkMetadata | undefined {
    const match = text.match(MARK_PATTERN)
    if (!match) {
      return undefined
    }

    const prefix = match[1]
    const prefixStart = text.indexOf(prefix)
    if (prefixStart === -1) {
      return undefined
    }

    const prefixEnd = prefixStart + prefix.length
    const colonIndex = text.toUpperCase().indexOf('MARK:')
    if (colonIndex === -1) {
      return undefined
    }

    const afterColon = text.slice(colonIndex + 'MARK:'.length)
    const trimmedAfter = afterColon.trim()
    const hasLeadingDash = trimmedAfter.startsWith('-')
    const hasTrailingDash = trimmedAfter.endsWith('-')
    const rawLabel = trimmedAfter.replace(/^-/, '').replace(/-$/, '').trim()
    const normalizedLabel = rawLabel.toLowerCase()

    return {
      prefix,
      prefixStart,
      prefixEnd,
      hasLeadingDash,
      hasTrailingDash,
      rawLabel,
      normalizedLabel,
      trimmedAfter,
    }
  }

  isSupportedDocument(editor: TextEditor | undefined) {
    if (!editor) {
      return false
    }

    const activationLanguages = new Set(ACTIVATION_LANGUAGES)
    return activationLanguages.has(editor.document.languageId)
  }

  documentChangeHandler(event: TextDocumentChangeEvent) {
    window.visibleTextEditors
      .filter((editor) => editor.document.uri.toString() === event.document.uri.toString())
      .forEach((editor) => {
        if (!this.isSupportedDocument(editor)) {
          return
        }
        this.applyDecorations(editor)
      })
  }

  updateVisibleEditors() {
    this.ensureDecorations()
    const topBorder = this.topBorderDecoration!
    const bottomBorder = this.bottomBorderDecoration!
    const dualBorder = this.dualBorderDecoration!
    const label = this.labelDecoration!

    window.visibleTextEditors.forEach((editor) => {
      if (!this.isSupportedDocument(editor)) {
        editor.setDecorations(topBorder, [])
        editor.setDecorations(bottomBorder, [])
        editor.setDecorations(dualBorder, [])
        editor.setDecorations(label, [])
        return
      }

      this.applyDecorations(editor)
    })
  }

  configureFromSettings(): Void {
    const config = workspace.getConfiguration(CONFIG_NAMESPACE)
    this.isEnabled = config.get<boolean>('enable', true)
    const override = (config.get<string>('borderColor') ?? '').trim()
    const color = override.length > 0 ? override : new ThemeColor('editor.lineHighlightBorder')

    this.dispose()

    const baseBorderOptions = {
      isWholeLine: true,
      borderStyle: 'solid',
      borderColor: color,
      overviewRulerColor: color,
      overviewRulerLane: OverviewRulerLane.Full,
    } as const

    this.topBorderDecoration = window.createTextEditorDecorationType({
      ...baseBorderOptions,
      borderWidth: '1px 0 0 0',
    })

    this.bottomBorderDecoration = window.createTextEditorDecorationType({
      ...baseBorderOptions,
      borderWidth: '0 0 1px 0',
    })

    this.dualBorderDecoration = window.createTextEditorDecorationType({
      ...baseBorderOptions,
      borderWidth: '1px 0 1px 0',
    })

    const labelColor = (config.get<string>('labelColor') ?? '').trim()
    const labelFontWeight = (config.get<string>('labelFontWeight') ?? 'bold').trim()
    const labelOptions: Parameters<typeof window.createTextEditorDecorationType>[0] = {
      rangeBehavior: DecorationRangeBehavior.ClosedClosed,
    }

    if (labelColor.length > 0) {
      labelOptions.color = labelColor
    }

    if (labelFontWeight.length > 0) {
      labelOptions.fontWeight = labelFontWeight
    }

    this.labelDecoration = window.createTextEditorDecorationType(labelOptions)
  }

  ensureDecorations(): void {
    if (
      !this.topBorderDecoration ||
      !this.bottomBorderDecoration ||
      !this.dualBorderDecoration ||
      !this.labelDecoration
    ) {
      this.configureFromSettings()
    }
  }

  collectMarkRanges(editor: TextEditor): {
    topBorderRanges: Range[]
    bottomBorderRanges: Range[]
    dualBorderRanges: Range[]
    labelRanges: DecorationOptions[]
  } {
    const topBorderRanges: Range[] = []
    const bottomBorderRanges: Range[] = []
    const dualBorderRanges: Range[] = []
    const labelRanges: DecorationOptions[] = []
    const { document } = editor

    for (let lineIndex = 0; lineIndex < document.lineCount; lineIndex += 1) {
      const line = document.lineAt(lineIndex)
      const markInfo = this.parse(line.text)
      if (!markInfo) {
        continue
      }

      if (markInfo.hasLeadingDash && markInfo.hasTrailingDash && markInfo.rawLabel.length > 0) {
        dualBorderRanges.push(line.range)
      } else if (markInfo.hasLeadingDash) {
        topBorderRanges.push(line.range)
      } else if (markInfo.hasTrailingDash) {
        bottomBorderRanges.push(line.range)
      }

      if (markInfo.prefixStart === -1) {
        continue
      }

      const start = new Position(lineIndex, markInfo.prefixStart)
      const end = new Position(lineIndex, markInfo.prefixEnd)
      labelRanges.push({ range: new Range(start, end) })
    }

    return { topBorderRanges, bottomBorderRanges, dualBorderRanges, labelRanges }
  }

  applyDecorations(editor: TextEditor) {
    this.ensureDecorations()
    const topBorder = this.topBorderDecoration!
    const bottomBorder = this.bottomBorderDecoration!
    const dualBorder = this.dualBorderDecoration!
    const label = this.labelDecoration!

    if (!this.isEnabled) {
      editor.setDecorations(topBorder, [])
      editor.setDecorations(bottomBorder, [])
      editor.setDecorations(dualBorder, [])
      editor.setDecorations(label, [])
      return
    }

    const { topBorderRanges, bottomBorderRanges, dualBorderRanges, labelRanges } =
      this.collectMarkRanges(editor)
    editor.setDecorations(topBorder, topBorderRanges)
    editor.setDecorations(bottomBorder, bottomBorderRanges)
    editor.setDecorations(dualBorder, dualBorderRanges)
    editor.setDecorations(label, labelRanges)
  }

  computeFoldingRanges(document: TextDocument): FoldingRange[] {
    type OpenSection = { startLine: number; labelKey: string }

    const markLines: Array<{ line: number; info: MarkMetadata }> = []
    for (let lineIndex = 0; lineIndex < document.lineCount; lineIndex += 1) {
      const info = this.parse(document.lineAt(lineIndex).text)
      if (info) {
        markLines.push({ line: lineIndex, info })
      }
    }

    const ranges: FoldingRange[] = []
    const openSections: OpenSection[] = []

    const closeSection = (section: OpenSection, endLine: number) => {
      if (endLine > section.startLine) {
        ranges.push({ start: section.startLine, end: endLine, kind: FoldingRangeKind.Region })
      }
    }

    const closeAllOpenBefore = (lineNumber: number) => {
      while (openSections.length > 0) {
        const section = openSections.pop()
        if (section) {
          closeSection(section, Math.max(lineNumber - 1, section.startLine))
        }
      }
    }

    markLines.forEach(({ line, info }) => {
      const labelKey =
        info.rawLabel.length > 0 ? info.normalizedLabel : `__codemark_${line.toString()}__`

      let matchedClose = false
      if (info.hasTrailingDash && !info.hasLeadingDash && info.rawLabel.length > 0) {
        for (let i = openSections.length - 1; i >= 0; i -= 1) {
          if (openSections[i].labelKey === labelKey) {
            const section = openSections.splice(i, 1)[0]
            closeSection(section, Math.max(line - 1, section.startLine))
            matchedClose = true
            break
          }
        }
      }

      const shouldOpen = info.hasLeadingDash || (info.hasTrailingDash && !matchedClose)

      if (shouldOpen) {
        closeAllOpenBefore(line)
        openSections.push({ startLine: line, labelKey })
      }
    })

    closeAllOpenBefore(document.lineCount)

    return ranges
  }

  dispose(): void {
    this.topBorderDecoration?.dispose()
    this.bottomBorderDecoration?.dispose()
    this.dualBorderDecoration?.dispose()
    this.labelDecoration?.dispose()

    this.topBorderDecoration = undefined
    this.bottomBorderDecoration = undefined
    this.dualBorderDecoration = undefined
    this.labelDecoration = undefined
  }
}
