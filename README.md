# Athlete Motion

[![CI](https://github.com/mrsk87/athleteMotion/actions/workflows/ci.yml/badge.svg)](https://github.com/mrsk87/athleteMotion/actions/workflows/ci.yml)

Cycling posture analysis (bike fit) from a camera, video, or photos. The app detects the rider's joints, measures joint angles, and suggests adjustments to the bike.

![Athlete Motion interface](docs/screenshot.png)

## Features

- Step-by-step flow: rider and bike measurements, camera analysis, report, and before/after comparison
- Joint-angle measurement from live camera, uploaded video, or photos
- Interchangeable pose engines behind a common interface: MediaPipe, YOLO pose, RTMPose, and OpenCV markers
- Sessions stored in SQLite, with PDF reports
- Interface in Portuguese and English

## Tech stack

| Layer | Technologies |
| --- | --- |
| Backend | Python, FastAPI, SQLAlchemy, SQLite, OpenCV, MediaPipe, ONNX Runtime |
| Frontend | Vue 3, HTML5 Canvas |
| Quality | pytest, GitHub Actions |

## Getting started

Requirements: Python 3.11+, Node.js 20+.

```bash
git clone https://github.com/mrsk87/athleteMotion.git
cd athleteMotion

python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt

cd frontend/mediapipe
npm install
cd ../..

python start.py
```

`start.py` runs both services:

- App: http://localhost:8081
- API docs: http://localhost:8000/docs

GPU acceleration through DirectML is available on Windows only. On Linux and macOS the standard ONNX Runtime is installed. Model weights are not included, see [`models/README.md`](models/README.md).

## Tests

```bash
pytest tests/
```

## Project structure

```
src/api/             REST and WebSocket routes
src/domain/          biomechanics rules and pose engines
src/infrastructure/  database and hardware detection
src/services/        session use cases and report generation
frontend/mediapipe/  Vue application
tests/               unit and integration tests
```

More detail (in Portuguese): [architecture](ARCHITECTURE.md), [code standards](STANDARDS.md), [contributing](CONTRIBUTING.md).

## Disclaimer

This is a personal project. Its suggestions do not replace a professional bike fit or medical advice.

## License

[MIT](LICENSE)
