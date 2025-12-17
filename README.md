# VAM Animator

A standalone application for editing Virt-a-mate (VaM) animations.

## Features

- **Import Animations**: Load `.json` animation files from VaM.
- **3D Visualization**: View animation paths with color-coded gradients (Red=Start, Green=Middle, Blue=End).
- **Timeline**: Scrub through the animation.
- **Playback Controls**: Play, Pause, Skip.
- **Keyframe Editing**:
    - Select controllers by clicking on them.
    - Move and Rotate controllers using the gizmo.
    - **Add/Update Keyframes**: Save changes at the current time.
    - **Delete Keyframes**: Remove keyframes at the current time.
    - **Timeline Indicators**: See where keyframes are located on the timeline.

## Getting Started

1.  Install dependencies:
    ```bash
    npm install
    ```

2.  Run the development server:
    ```bash
    npm run dev
    ```

3.  Open your browser at `http://localhost:5173`.

4.  Click "Choose File" and select a VaM animation JSON file (e.g., `basicmovement.json`).

## Tech Stack

- React
- Vite
- Three.js (@react-three/fiber)
- TailwindCSS
