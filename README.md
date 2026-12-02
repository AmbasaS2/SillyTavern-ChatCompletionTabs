# Chat Completion Tabs

Lightweight SillyTavern extension that adds Parameters/Prompts tabs to the Chat Completion presets panel. Keep the OpenAI preset editor tidy while quickly switching between the controls you tweak the most.

<img src=".github/preview.png" alt="Extension preview" width="400" height="auto">

## Installation

Go to **Extensions > Install extension** , then paste the following Git URL:
```
https://github.com/AmbasaS2/SillyTavern-ChatCompletionTabs
```

## Behavior

- Two tabs with the original native controls and their settings preserved.
- Remembers the selected tab and each tab's scroll position during the session.
- Reacts to drawer visibility, API and preset changes. A delayed mount gets at most three retries per trigger.
- Native theme colors, equal-width touch targets, and keyboard navigation.
- Disabling restores the native settings layout. New controls within the native settings roots remain available; settings outside those roots are left alone.

Run `node --test` for dependency-free regression tests. Real SillyTavern, third-party themes and mobile layout still need integration testing.

#  License
AGPL-3.0
