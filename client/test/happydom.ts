// Gives `bun test` a browser DOM (document, window, ...) for component tests. Preloaded via bunfig.toml.
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register()
