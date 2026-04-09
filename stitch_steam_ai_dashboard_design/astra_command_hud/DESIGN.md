# Design System Document: The Galactic HUD

## 1. Overview & Creative North Star
**Creative North Star: "The Tactical Glass Horizon"**

This design system moves away from the flat, static interfaces of the past and into the realm of high-fidelity aerospace instrumentation. We are not building a website; we are engineering a cockpit HUD (Heads-Up Display). The aesthetic breaks the "standard grid" through **concentric depth**, **curvilinear framing**, and **holographic layering**. 

By utilizing intentional asymmetry—where diagnostic data might bleed off-canvas or radar sweeps break the container bounds—we create a sense of being inside a vast, functional machine. The experience should feel like looking through a pressurized glass canopy into the void of space, where information is projected directly onto the lens of the journey.

---

## 2. Colors & Atmospheric Lighting
Our palette is rooted in the deep obsidian of the vacuum, punctuated by ionized blues and emergency-burn oranges.

### The Palette
*   **Primary (Ion Blue):** `#a8e8ff` (Active state, primary data)
*   **Secondary (Solar Flare):** `#ffb77d` (Warnings, propulsion, heat signatures)
*   **Tertiary (Plasma Green):** `#00fcc0` (System 'Go' status, life support)
*   **Background (The Void):** `#0f1418`

### The "No-Line" Rule
Traditional 1px borders are strictly prohibited. In a cockpit, boundaries are defined by light projection and material thickness. 
*   **Tonal Transitions:** Define sections by moving from `surface` to `surface-container-low`.
*   **Glow-Bleed:** Instead of a line, use a subtle 1-2px inner-shadow with the `surface-tint` color at 10% opacity to simulate the edge of a glass panel catching light.

### Glass & Gradient Rule
To achieve the "Holographic" feel, all primary surfaces must use **Glassmorphism**:
*   **Fill:** `surface-container` at 60% opacity.
*   **Backdrop-Blur:** Minimum `12px` to `20px`.
*   **Signature Gradient:** For high-action CTAs, use a linear gradient from `primary` (`#a8e8ff`) to `primary-container` (`#00d4ff`) at a 135-degree angle.

---

## 3. Typography: Data Meets Destiny
We utilize a high-contrast pairing of **Space Grotesk** (for aggressive, futuristic headlines) and **Inter** (for high-density monospaced-style data readability).

*   **Display-LG (Space Grotesk):** 3.5rem. Used for critical ship status (e.g., "WARP DRIVE ACTIVE"). Tracking should be set to -2% for a dense, technical feel.
*   **Headline-MD (Space Grotesk):** 1.75rem. For module titles (e.g., "Engine Diagnostics").
*   **Body-MD (Inter):** 0.875rem. For tactical readouts. Ensure line-height is tight (1.2) to mimic dense computer terminals.
*   **Label-SM (Space Grotesk):** 0.6875rem. All-caps with +10% letter spacing. Used for hardware labels and "fun technical imagery" tags.

---

## 4. Elevation & Depth: Tonal Layering
In the void, light is your only guide to depth. We replace drop shadows with **Luminous Stacking**.

*   **The Layering Principle:** 
    1.  **Base:** `surface` (The ship's frame).
    2.  **Middle:** `surface-container-low` (Secondary readouts).
    3.  **Top:** `surface-bright` or `surface-container-highest` (Active modal/Hologram).
*   **Ambient Shadows:** For floating HUD elements, use a shadow with the `primary` color at 5% opacity, `0px 20px 40px` blur. This creates a "glow" rather than a "shadow."
*   **Ghost Borders:** If a boundary is required for legibility, use `outline-variant` at 15% opacity. Never use solid, high-contrast strokes.

---

## 5. Components

### Buttons (Tactile Triggers)
*   **Primary:** A solid `primary` fill with `on-primary` text. Use the `xl` (1.5rem) roundedness to mimic ergonomic ship handles. Apply a `0px 0px 15px` outer glow using `primary` at 30% opacity on hover.
*   **Secondary:** Ghost-style with a `primary` "Ghost Border" (15% opacity) and `primary` text.
*   **Diagnostic (Tertiary):** Text-only using `secondary_fixed_dim`. Used for low-priority ship logs.

### Cards (Diagnostic Modules)
*   **Rule:** Forbid divider lines.
*   **Structure:** Use `surface-container-low` with `xl` (1.5rem) corner radii. To separate content, use a vertical `1.5rem` spacing gap or a subtle shift to `surface-container-lowest` for inner data buckets.

### Inputs (Terminal Entry)
*   **Styling:** Underline-only style using `outline`. On focus, the underline transforms into a `primary` glow, and the background shifts to `surface-container-high`.
*   **Feedback:** Error states use `error` (#ffb4ab) with a subtle "flicker" animation to mimic a malfunctioning circuit.

### Signature Ship Components
*   **The Radar Sweep:** A circular `tertiary` container with a rotating conic-gradient (0% to 20% opacity) to simulate a scanning diagnostic.
*   **The Power Bar:** Use a segmented progress bar (rather than a solid line) using `secondary` blocks to represent engine heat or fuel levels.

---

## 6. Do’s and Don'ts

### Do:
*   **Do** embrace asymmetry. Position a small monospaced label in the far corner of a large container to create a "technical blueprint" vibe.
*   **Do** use "Ship Contours." Ensure all large containers use `xl` or `lg` roundedness to mimic the aerodynamic interior of a cockpit.
*   **Do** layer text over subtle "scanning" textures (1px repeating lines at 5% opacity).

### Don’t:
*   **Don’t** use pure black or pure white. It flattens the "Atmospheric" depth of the cockpit.
*   **Don’t** use standard "Material" shadows. If it doesn't look like it's emitting light or caught in a beam, it doesn't belong in the HUD.
*   **Don’t** use sharp 90-degree corners. Spaceships are built with curves to withstand pressure; your UI should reflect that structural integrity.

### Accessibility Note:
While we lean into glassmorphism, ensure all text on `primary` and `secondary` surfaces meets a 4.5:1 contrast ratio. Use `on-surface` for all critical body text to ensure legibility against the dark void of the `background`.