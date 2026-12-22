"""Casos de uso das sessões de BikeFit: iniciar, registar amostras, concluir e consultar.

As funções recebem a sessão da base de dados e não fazem commit: quem as chama decide onde a transação
começa e acaba (ver ``unit_of_work``).
"""
from __future__ import annotations

import datetime
import json
from collections.abc import Iterable

from sqlalchemy.orm import Session

from ..domain.biomechanics import (
    BIOMECHANIC_THRESHOLDS,
    FlexibilityLevel,
    RidingStyle,
    calculate_lemond_saddle_height,
    evaluate_kops_alignment,
    evaluate_posture_angles,
    evaluate_saddle_drop,
)
from ..infrastructure.database import AthleteModel, BikeModel, FitSessionModel, PostureSnapshotModel
from ..schemas.fit import DiagnosticItem, FitReportResponse, FitSessionCreate, SnapshotCreate

IN_PROGRESS = "IN_PROGRESS"
COMPLETED = "COMPLETED"


class NotFoundError(Exception):
    """O registo pedido não existe."""


class SessionClosedError(Exception):
    """A sessão já terminou e não aceita novas amostras."""


def get_session(db: Session, session_id: str) -> FitSessionModel:
    fit_session = db.query(FitSessionModel).filter_by(id=session_id).first()
    if not fit_session:
        raise NotFoundError("Sessão não encontrada.")
    return fit_session


def list_athlete_sessions(db: Session, athlete_id: str) -> list[FitSessionModel]:
    return (
        db.query(FitSessionModel)
        .filter_by(athlete_id=athlete_id)
        .order_by(FitSessionModel.started_at.desc())
        .all()
    )


def start_session(db: Session, payload: FitSessionCreate) -> FitSessionModel:
    athlete = db.query(AthleteModel).filter_by(id=payload.athlete_id).first()
    if not athlete:
        raise NotFoundError("Atleta não encontrado.")
    bike = db.query(BikeModel).filter_by(id=payload.bike_id).first()
    if not bike:
        raise NotFoundError("Bicicleta não encontrada.")

    thresholds = BIOMECHANIC_THRESHOLDS[riding_style_of(bike)]
    fit_session = FitSessionModel(
        athlete_id=athlete.id,
        bike_id=bike.id,
        status=IN_PROGRESS,
        theoretical_saddle_height_cm=calculate_lemond_saddle_height(athlete.inseam_cm),
        target_knee_min=thresholds.knee_extension_min,
        target_knee_max=thresholds.knee_extension_max,
        target_back_min=thresholds.torso_inclination_min,
        target_back_max=thresholds.torso_inclination_max,
    )
    db.add(fit_session)
    db.flush()  # preenche o id e as datas antes do commit
    return fit_session


def record_snapshot(db: Session, session_id: str, payload: SnapshotCreate) -> PostureSnapshotModel:
    fit_session = get_session(db, session_id)
    if fit_session.status != IN_PROGRESS:
        raise SessionClosedError("Esta sessão já foi concluída ou cancelada e não aceita novos registos.")

    knee = payload.knee_angle
    snapshot = PostureSnapshotModel(
        session_id=session_id,
        frame_index=payload.frame_index,
        knee_angle=knee,
        back_angle=payload.back_angle,
        arm_angle=payload.arm_angle,
        ankle_angle=payload.ankle_angle,
        is_compliant=bool(knee) and fit_session.target_knee_min <= knee <= fit_session.target_knee_max,
        raw_landmarks_json=json.dumps(payload.raw_landmarks) if payload.raw_landmarks else None,
    )
    db.add(snapshot)
    db.flush()
    return snapshot


def complete_session(db: Session, session_id: str) -> FitReportResponse:
    """Guarda as médias e o resumo. Tudo na mesma transação: ou fica completo, ou não fica nada."""
    fit_session = get_session(db, session_id)
    snapshots = db.query(PostureSnapshotModel).filter_by(session_id=session_id).all()

    fit_session.measured_avg_knee_angle = _average(item.knee_angle for item in snapshots)
    fit_session.measured_avg_back_angle = _average(item.back_angle for item in snapshots)
    fit_session.measured_avg_arm_angle = _average(item.arm_angle for item in snapshots)
    fit_session.measured_avg_ankle_angle = _average(item.ankle_angle for item in snapshots)
    fit_session.status = COMPLETED
    fit_session.completed_at = datetime.datetime.now(datetime.timezone.utc)

    report = build_report(fit_session)
    fit_session.summary_json = json.dumps(
        {
            "overall_compliance_percentage": report.overall_compliance_percentage,
            "diagnostics": [item.model_dump() for item in report.diagnostics],
        }
    )
    return report


def build_report(fit_session: FitSessionModel) -> FitReportResponse:
    diagnostics = [
        DiagnosticItem(**{name: getattr(item, name) for name in DiagnosticItem.model_fields})
        for item in diagnose(fit_session)
    ]
    compliant = sum(item.is_compliant for item in diagnostics)
    bike = fit_session.bike
    return FitReportResponse(
        session_id=fit_session.id,
        athlete_name=fit_session.athlete.name,
        bike_model=bike.brand_model,
        riding_style=bike.bike_type,
        status=fit_session.status,
        theoretical_saddle_height_cm=fit_session.theoretical_saddle_height_cm,
        current_saddle_height_cm=bike.current_saddle_height_cm,
        measured_avg_knee_angle=fit_session.measured_avg_knee_angle,
        measured_avg_back_angle=fit_session.measured_avg_back_angle,
        measured_avg_arm_angle=fit_session.measured_avg_arm_angle,
        measured_avg_ankle_angle=fit_session.measured_avg_ankle_angle,
        diagnostics=diagnostics,
        overall_compliance_percentage=round(compliant / max(len(diagnostics), 1) * 100, 1),
        completed_at=fit_session.completed_at,
    )


def diagnose(fit_session: FitSessionModel):
    """Compara os ângulos médios da sessão com os alvos da modalidade."""
    bike = fit_session.bike
    return evaluate_posture_angles(
        modality=riding_style_of(bike),
        knee_angle=fit_session.measured_avg_knee_angle,
        back_angle=fit_session.measured_avg_back_angle,
        arm_angle=fit_session.measured_avg_arm_angle,
        ankle_angle=fit_session.measured_avg_ankle_angle,
        current_saddle_height_cm=bike.current_saddle_height_cm if bike else None,
        theoretical_saddle_height_cm=fit_session.theoretical_saddle_height_cm,
    )


def summarize_angles(fit_session: FitSessionModel, language: str) -> list[dict]:
    return [
        {
            "name": item.joint_name.capitalize(),
            "angle": item.measured_angle,
            "range": f"{item.ideal_min:.0f}° - {item.ideal_max:.0f}°",
            "compliant": item.is_compliant,
            "recommendation": _translated(item, language),
        }
        for item in diagnose(fit_session)
    ]


def summarize_kops(offset_mm: float | None, language: str) -> dict | None:
    if offset_mm is None:
        return None
    result = evaluate_kops_alignment(offset_mm)
    return {
        "offset_mm": result.offset_mm,
        "is_aligned": result.is_aligned,
        "recommendation": _translated(result, language),
    }


def summarize_saddle_drop(fit_session: FitSessionModel, drop_cm: float | None, language: str) -> dict | None:
    if drop_cm is None:
        return None
    athlete = fit_session.athlete
    flexibility = (
        FlexibilityLevel(athlete.flexibility.lower())
        if athlete and athlete.flexibility
        else FlexibilityLevel.MEDIUM
    )
    result = evaluate_saddle_drop(drop_cm, riding_style_of(fit_session.bike), flexibility)
    return {
        "measured_drop_cm": result.measured_drop_cm,
        "is_compliant": result.is_compliant,
        "recommendation": _translated(result, language),
    }


def describe_athlete(athlete: AthleteModel | None) -> dict:
    return {
        "name": athlete.name if athlete else "Ciclista",
        "height_cm": athlete.height_cm if athlete else "-",
        "inseam_cm": athlete.inseam_cm if athlete else "-",
        "flexibility": athlete.flexibility if athlete else "medium",
    }


def describe_bike(bike: BikeModel | None) -> dict | None:
    if not bike:
        return None
    return {
        "modality": bike.bike_type,
        "current_saddle_height_cm": bike.current_saddle_height_cm,
        "crank_length_mm": bike.crank_length_mm,
    }


def riding_style_of(bike: BikeModel | None) -> RidingStyle:
    try:
        return RidingStyle(bike.bike_type.lower()) if bike else RidingStyle.ROAD
    except ValueError:
        return RidingStyle.ROAD


def _average(angles: Iterable[float | None]) -> float | None:
    valid = [angle for angle in angles if angle is not None and angle > 0]
    return round(sum(valid) / len(valid), 1) if valid else None


def _translated(item, language: str) -> str:
    return item.recommendation_pt if language.lower() == "pt" else item.recommendation_en
