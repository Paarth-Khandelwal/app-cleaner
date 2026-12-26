# App Cleaner brand guide

This describes the app as it is today. The colours live at the top of `app-cleaner.html`; change them there first, then here.

## In one line

App Cleaner uninstalls Windows apps and removes what they leave behind, to the Recycle Bin or forever, as the person chooses.

**Personality:** calm, careful, plain. It is a tidy helper, not a "speed up your PC" product.

## Name and icon

- Write **App Cleaner**: two words, two capitals.
- The icon is a folder with a tick. The app icon is a filled teal folder on a dark rounded square. The small mark in the title bar is the same idea as an outline.
- Don't use a broom, bin, shield or lightning bolt, and don't use another app's logo.

## Colours

| Use | Dark | Light |
|---|---|---|
| Accent (main button, tick, focus ring) | `#5CC8BE` | `#0B6B63` |
| Text on accent | `#06211E` | `#FFFFFF` |
| Window | `#17181B` | `#EEF0F3` |
| Content area | `#1E2024` | `#FFFFFF` |
| Main text | `#F2F3F5` | `#15171A` |
| Quieter text | `#B6BAC2` | `#4E545E` |
| badges that ask for care, such as "Check first", "Not sure" and "Has saves" | `#F2BE7C` | `#8A4B00` |
| Error | `#FF9AA2` | `#B3261E` |

**Looks:** dark (the default), light and glass. Glass uses the dark text colours over a soft pine, navy and plum background. Keep the file list nearly solid there, so names stay easy to read.

**Where colours live:** the top of `app-cleaner.html` has three layers. Raw values (`--teal-300`) feed meanings (`--accent`), which feed parts (`--button-bg`). To change a colour everywhere, change the raw value. To change one look, change its meaning.

- Teal means "you can act here" or "this is chosen". Don't use it as decoration.
- Amber marks folders and the badges that ask for care, such as "Check first", "Not sure" and "Has saves".
- Never rely on colour alone: every badge has words in it.
- Any new text colour needs a contrast of at least 4.5:1.

## Type and icons

- Segoe UI, the Windows font: 14px for text, 12px for small labels, 20px semibold for titles.
- Outline icons from one set, never emoji.

## Words

| Say | Not | Why |
|---|---|---|
| leftovers | junk, trash, residue | They may still matter to someone |
| Uninstall | Erase, Wipe | One word for the whole job. "Delete forever" is only for files that skip the Recycle Bin |
| Same name / Similar name / Check first | Safe / Unsafe | The app compares names; it can't promise safety |
| Nothing found | Your PC is clean | It only searched for one name |

- Short, plain sentences. Say what happened, then what to do next.
- In errors, don't joke and don't blame the user.
- Never use scare tactics ("217 problems found!") or promise a faster PC.
- "All clean" is only for when every item in the list has been moved.

## Check before changing the app

1. Does the question box list every file, offer **Recycle Bin** first, and ask for an extra tick before **Delete forever**?
2. Does it still ask before moving anything?
3. Does it read well in dark, light and glass?
4. Are the name, icon and words the same as above?
