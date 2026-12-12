# Test devices

Record `chrome://version` and the **Graphics Feature Status** section of `chrome://gpu` for every device we test on.

## Device A — Chromebook on board "nissa" (recorded 2026-12-11)

| Field | Value |
|---|---|
| Chrome | 158.0.8127.135 (64-bit), stable channel |
| ChromeOS platform | 16868.39.0 |
| Board / customization | `nissa` / `uldren` |
| V8 | 15.8.62.97 |
| Form factor | Clamshell |
| GPU flags | ANGLE on Vulkan enabled by default (`DefaultANGLEVulkan`, `VulkanFromANGLE`) |
| `chrome://gpu` WebGL2 status | **not recorded yet** |

Notes:
- "nissa" is Google's board family for Intel Alder Lake-N Chromebooks (N100 / N200 class, 2023+). That makes this most likely the **2023 Dell Chromebook 3120**, not the 2015 "Dell Chromebook 11 3120" the Phase 1 proposal assumed. *(verify model on the bottom sticker or Settings → About ChromeOS)*
- Chrome 158 is current, so modern JavaScript is fine and there is no browser-version problem.
- Alder Lake-N has a much stronger GPU than the 2015 model. WebGL 2 is expected but must be confirmed in `chrome://gpu`.

## Device B — Dell Chromebook 3100

Not recorded yet.
