"""Rotas das sessões de BikeFit. Só traduzem HTTP; as regras estão em ``services/session_service.py``."""
from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from ...infrastructure.database import get_db
from ...infrastructure.uow import unit_of_work
from ...schemas.fit import (
    FitReportResponse,
    FitSessionCreate,
    FitSessionResponse,
    SnapshotCreate,
    SnapshotResponse,
)
from ...services import session_service as service
from ...services.ai_coach import generate_coaching_narrative
from ...services.report_generator import generate_bikefit_pdf

router = APIRouter(prefix="/sessions", tags=["sessions"])

_KOPS_TOLERANCE_MM = 5.0


@contextmanager
def _http_errors() -> Iterator[None]:
    """Converte os erros do serviço em respostas HTTP."""
    try:
        yield
    except service.NotFoundError as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(error)) from error
    except service.SessionClosedError as error:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(error)) from error


@router.post("", response_model=FitSessionResponse, status_code=status.HTTP_201_CREATED)
def start_fit_session(payload: FitSessionCreate):
    """Inicia uma sessão de BikeFit para um ciclista e a sua bicicleta."""
    with _http_errors(), unit_of_work() as db:
        return FitSessionResponse.model_validate(service.start_session(db, payload))


@router.post("/{session_id}/snapshot", response_model=SnapshotResponse, status_code=status.HTTP_201_CREATED)
def record_posture_snapshot(session_id: str, payload: SnapshotCreate):
    """Regista uma amostra dos ângulos durante a análise ao vivo."""
    with _http_errors(), unit_of_work() as db:
        return SnapshotResponse.model_validate(service.record_snapshot(db, session_id, payload))


@router.post("/{session_id}/complete", response_model=FitReportResponse)
def complete_fit_session(session_id: str):
    """Termina a sessão, calcula as médias e devolve o relatório."""
    with _http_errors(), unit_of_work() as db:
        return service.complete_session(db, session_id)


@router.get("/{session_id}/report", response_model=FitReportResponse)
def get_fit_session_report(session_id: str, db: Session = Depends(get_db)):
    """Consulta o relatório de uma sessão."""
    with _http_errors():
        return service.build_report(service.get_session(db, session_id))


@router.get("/by-athlete/{athlete_id}", response_model=list[FitSessionResponse])
def get_athlete_sessions(athlete_id: str, db: Session = Depends(get_db)):
    """Lista as sessões de um atleta, da mais recente para a mais antiga."""
    return [FitSessionResponse.model_validate(item) for item in service.list_athlete_sessions(db, athlete_id)]


@router.get("/{session_id}/pdf")
def download_session_pdf(
    session_id: str,
    lang: str = Query("pt", description="Idioma do relatório (pt ou en)"),
    kops_offset: float | None = Query(None, description="Desvio KOPS em mm"),
    saddle_drop: float | None = Query(None, description="Desnível do selim em cm"),
    cadence_rpm: int | None = Query(None, description="Cadência média em RPM"),
    power_watts: int | None = Query(None, description="Potência média em Watts"),
    db: Session = Depends(get_db),
):
    """Gera o relatório da sessão em PDF."""
    with _http_errors():
        fit_session = service.get_session(db, session_id)

    pdf_bytes = generate_bikefit_pdf(
        athlete_data=service.describe_athlete(fit_session.athlete),
        bike_data=service.describe_bike(fit_session.bike),
        session_data={
            "cadence_rpm": cadence_rpm if cadence_rpm is not None else "-",
            "power_watts": power_watts if power_watts is not None else "-",
        },
        angles_summary=service.summarize_angles(fit_session, lang),
        kops_data=service.summarize_kops(kops_offset, lang),
        saddle_drop_data=service.summarize_saddle_drop(fit_session, saddle_drop, lang),
        language=lang,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="bikefit_report_{session_id[:8]}.pdf"'},
    )


@router.get("/{session_id}/ai-coach")
def get_ai_coaching_report(
    session_id: str,
    lang: str = Query("pt", description="Idioma do parecer (pt ou en)"),
    kops_offset: float | None = Query(None, description="Desvio KOPS em mm"),
    cadence_rpm: int | None = Query(None, description="Cadência média em RPM"),
    power_watts: int | None = Query(None, description="Potência média em Watts"),
    db: Session = Depends(get_db),
):
    """Devolve um parecer escrito sobre a sessão."""
    with _http_errors():
        fit_session = service.get_session(db, session_id)

    kops_data = None
    if kops_offset is not None:
        kops_data = {"offset_mm": kops_offset, "is_aligned": abs(kops_offset) <= _KOPS_TOLERANCE_MM}
    return generate_coaching_narrative(
        athlete_data=service.describe_athlete(fit_session.athlete),
        bike_data=service.describe_bike(fit_session.bike),
        angles_summary=service.summarize_angles(fit_session, lang),
        kops_data=kops_data,
        cadence_rpm=cadence_rpm,
        power_watts=power_watts,
        language=lang,
    )
