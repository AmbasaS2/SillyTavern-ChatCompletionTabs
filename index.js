/**
 * Chat Completion Tabs extension for SillyTavern
 */

// Extension version (the original UI behavior is preserved)
const VERSION = "1.1.0";

// Enable/disable is controlled by SillyTavern's built-in extension manager.
import { OpenAITabManager } from './components/openai-tab-manager.js';
import { eventSource, event_types } from '../../../../script.js';

let openAITabManager = null;

(function initExtension() {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initExtensionUI, { once: true });
    } else {
        initExtensionUI();
    }
})();

function initExtensionUI() {
    if (openAITabManager) return;
    initializeOpenAITabs();
    const refresh = () => openAITabManager?.refreshTabs();
    eventSource.on(event_types.APP_READY, refresh);
    eventSource.on(event_types.MAIN_API_CHANGED, refresh);
    if (event_types.OAI_PRESET_CHANGED_AFTER) eventSource.on(event_types.OAI_PRESET_CHANGED_AFTER, refresh);
}

function initializeOpenAITabs() {
    if (!openAITabManager) {
        openAITabManager = new OpenAITabManager();
    }
}

// Export for debugging purposes
window.ChatCompletionTabs = {
    get openAITabManager() { return openAITabManager; },
    VERSION
};
