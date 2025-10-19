// MARK: - Imports
import {
  type ExtensionContext,
  type TextDocumentChangeEvent,
  window,
  workspace,
  commands,
  languages,
} from 'vscode'
import {
  EXTENSION_NAME,
  TOGGLE_ACTION_COMMAND_ID,
  CONFIG_NAMESPACE,
  ACTIVATION_LANGUAGES,
} from '@lib/constants'
import CodemarkService from './service'

// MARK: - Variables
let service: CodemarkService | undefined

// MARK: - Functions
function ensureService(): CodemarkService {
  if (!service) {
    service = new CodemarkService()
  }
  return service
}

// MARK: - Exports
export function activate(context: ExtensionContext) {
  const instance = ensureService()
  instance.configureFromSettings()
  instance.updateVisibleEditors()

  const disposables = [
    languages.registerFoldingRangeProvider(ACTIVATION_LANGUAGES, {
      provideFoldingRanges(document) {
        return ensureService().computeFoldingRanges(document)
      },
    }),
    window.onDidChangeVisibleTextEditors(() => {
      ensureService().updateVisibleEditors()
    }),
    window.onDidChangeActiveTextEditor(() => {
      ensureService().updateVisibleEditors()
    }),
    workspace.onDidChangeTextDocument((event: TextDocumentChangeEvent) => {
      ensureService().documentChangeHandler(event)
    }),
    workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(CONFIG_NAMESPACE)) {
        const current = ensureService()
        current.configureFromSettings()
        current.updateVisibleEditors()
      }
    }),
    commands.registerCommand(TOGGLE_ACTION_COMMAND_ID, async () => {
      const current = ensureService()
      const targetState = !current.isEnabled
      await workspace.getConfiguration(CONFIG_NAMESPACE).update('enable', targetState, true)
      current.isEnabled = targetState

      const humanState = targetState ? 'açık' : 'kapalı'
      window.setStatusBarMessage(`${EXTENSION_NAME} ${humanState}`, 2500)

      current.updateVisibleEditors()
      return targetState
    }),
  ]

  context.subscriptions.push(instance, ...disposables)
}

export function deactivate() {
  service?.dispose()
  service = undefined
}
