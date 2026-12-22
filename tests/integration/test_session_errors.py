"""Casos de erro das sessões e garantia de que uma transação falhada não deixa dados a meio."""
import pytest

import src.infrastructure.database as db_module
from src.infrastructure.uow import unit_of_work
from src.schemas.fit import FitSessionCreate
from src.services import session_service


@pytest.fixture
def session_id(client):
    athlete = client.post(
        "/api/v1/athletes",
        json={"name": "Ana", "height_cm": 170, "inseam_cm": 80, "flexibility": "medium"},
    ).json()
    bike = client.post(
        "/api/v1/bikes",
        json={"athlete_id": athlete["id"], "brand_model": "Teste", "bike_type": "road", "current_saddle_height_cm": 70},
    ).json()
    response = client.post("/api/v1/sessions", json={"athlete_id": athlete["id"], "bike_id": bike["id"]})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def snapshot(knee: float) -> dict:
    return {"frame_index": 1, "knee_angle": knee, "back_angle": 45, "arm_angle": 160, "ankle_angle": 95}


@pytest.mark.parametrize("path", ["report", "pdf", "ai-coach"])
def test_unknown_session_returns_404(client, path):
    assert client.get(f"/api/v1/sessions/unknown/{path}").status_code == 404


def test_completed_session_rejects_new_snapshots(client, session_id):
    url = f"/api/v1/sessions/{session_id}"
    assert client.post(f"{url}/snapshot", json=snapshot(150)).status_code == 201
    report = client.post(f"{url}/complete").json()
    assert report["measured_avg_knee_angle"] == 150
    assert client.get(f"{url}/report").json()["diagnostics"] == report["diagnostics"]
    assert client.post(f"{url}/snapshot", json=snapshot(150)).status_code == 400


def test_pdf_and_coach_accept_optional_measurements(client, session_id):
    url = f"/api/v1/sessions/{session_id}"
    client.post(f"{url}/snapshot", json=snapshot(150))
    client.post(f"{url}/complete")
    params = {"lang": "en", "kops_offset": 8, "saddle_drop": 5, "cadence_rpm": 90}
    pdf = client.get(f"{url}/pdf", params=params)
    assert pdf.content.startswith(b"%PDF")
    assert client.get(f"{url}/ai-coach", params=params).status_code == 200


def test_failure_rolls_back_the_whole_transaction(session_id):
    with db_module.SessionLocal() as db:
        original = session_service.get_session(db, session_id)
        payload = FitSessionCreate(athlete_id=original.athlete_id, bike_id=original.bike_id)

    with pytest.raises(RuntimeError), unit_of_work() as db:
        session_service.start_session(db, payload)
        raise RuntimeError("falha a meio")

    with db_module.SessionLocal() as db:
        assert len(session_service.list_athlete_sessions(db, payload.athlete_id)) == 1
