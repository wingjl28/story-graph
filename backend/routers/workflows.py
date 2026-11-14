"""Story-scoped layers and feedback. Every read/write passes story authorization."""
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import assert_story_access, get_current_uid
from ..database import get_session
from ..db_models import Layer, Feedback, Node, NodeType

router = APIRouter(prefix="/workflows", tags=["workflows"])


class LayerInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=120)
    color: str = Field(default="#38bdf8", pattern=r"^#[0-9a-fA-F]{6}$")
    type_ids: list[int] = Field(default_factory=list, max_length=1000)
    node_ids: list[int] = Field(default_factory=list, max_length=10000)
    excluded_node_ids: list[int] = Field(default_factory=list, max_length=10000)

    @field_validator("type_ids", "node_ids", "excluded_node_ids")
    @classmethod
    def unique_ids(cls, ids):
        return sorted(set(ids))


def layer_dict(row):
    return {k: getattr(row, k) for k in ("id", "name", "color", "type_ids", "node_ids", "excluded_node_ids")}


def validate_members(session, sid, owner_id, data):
    node_ids = set(data.node_ids + data.excluded_node_ids)
    if node_ids:
        found = set(session.scalars(select(Node.id).where(Node.story_graph_id == sid, Node.id.in_(node_ids))).all())
        if found != node_ids:
            raise HTTPException(400, "Layer nodes must belong to this story")
    if data.type_ids:
        found = set(session.scalars(select(NodeType.id).where(
            NodeType.id.in_(data.type_ids),
            (NodeType.story_graph_id == sid) | ((NodeType.scope == "shared") & (NodeType.owner_id == owner_id)),
        )).all())
        if found != set(data.type_ids):
            raise HTTPException(400, "Layer types must be available in this story")


@router.get("/{sid}/layers")
def list_layers(sid: int, session: Session = Depends(get_session), uid: int = Depends(get_current_uid)):
    assert_story_access(session, sid, uid, "viewer")
    return [layer_dict(r) for r in session.scalars(select(Layer).where(Layer.story_graph_id == sid).order_by(Layer.id)).all()]


@router.post("/{sid}/layers", status_code=201)
def create_layer(sid: int, data: LayerInput, session: Session = Depends(get_session), uid: int = Depends(get_current_uid)):
    story = assert_story_access(session, sid, uid, "editor")
    validate_members(session, sid, story.owner_id, data)
    row = Layer(story_graph_id=sid, **data.model_dump())
    session.add(row)
    session.commit()
    return layer_dict(row)


@router.put("/{sid}/layers/{lid}")
def update_layer(sid: int, lid: int, data: LayerInput, session: Session = Depends(get_session), uid: int = Depends(get_current_uid)):
    story = assert_story_access(session, sid, uid, "editor")
    row = session.get(Layer, lid)
    if row is None or row.story_graph_id != sid:
        raise HTTPException(404, "Layer not found")
    validate_members(session, sid, story.owner_id, data)
    for k, v in data.model_dump().items():
        setattr(row, k, v)
    session.commit()
    return layer_dict(row)


@router.delete("/{sid}/layers/{lid}")
def delete_layer(sid: int, lid: int, session: Session = Depends(get_session), uid: int = Depends(get_current_uid)):
    assert_story_access(session, sid, uid, "editor")
    row = session.get(Layer, lid)
    if row is None or row.story_graph_id != sid:
        raise HTTPException(404, "Layer not found")
    session.delete(row)
    session.commit()
    return {"ok": True}


Status = Literal["open", "in_progress", "next_release", "resolved", "wont_fix"]


class FeedbackInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["defect", "enhancement", "feature"] = "enhancement"
    summary: str = Field(min_length=1, max_length=200)
    details: str = Field(default="", max_length=10000)
    area: str = Field(default="Graph", max_length=120)


class FeedbackUpdate(BaseModel):
    status: Status
    resolution: str = Field(default="", max_length=10000)


class NoteInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    body: str = Field(min_length=1, max_length=5000)


def feedback_dict(row):
    return {k: getattr(row, k) for k in ("id", "author_id", "kind", "summary", "details", "area", "status", "resolution", "notes", "created_at")}


@router.get("/{sid}/feedback")
def list_feedback(sid: int, session: Session = Depends(get_session), uid: int = Depends(get_current_uid)):
    assert_story_access(session, sid, uid, "viewer")
    return [feedback_dict(r) for r in session.scalars(select(Feedback).where(Feedback.story_graph_id == sid).order_by(Feedback.id.desc())).all()]


@router.post("/{sid}/feedback", status_code=201)
def create_feedback(sid: int, data: FeedbackInput, session: Session = Depends(get_session), uid: int = Depends(get_current_uid)):
    assert_story_access(session, sid, uid, "viewer")
    row = Feedback(story_graph_id=sid, author_id=uid, **data.model_dump())
    session.add(row)
    session.commit()
    return feedback_dict(row)


def get_feedback(session, sid, fid):
    row = session.scalar(select(Feedback).where(Feedback.id == fid, Feedback.story_graph_id == sid).with_for_update())
    if row is None:
        raise HTTPException(404, "Feedback not found")
    return row


@router.put("/{sid}/feedback/{fid}")
def update_feedback(sid: int, fid: int, data: FeedbackUpdate, session: Session = Depends(get_session), uid: int = Depends(get_current_uid)):
    assert_story_access(session, sid, uid, "editor")
    row = get_feedback(session, sid, fid)
    row.status, row.resolution = data.status, data.resolution
    session.commit()
    return feedback_dict(row)


@router.post("/{sid}/feedback/{fid}/notes", status_code=201)
def add_note(sid: int, fid: int, data: NoteInput, session: Session = Depends(get_session), uid: int = Depends(get_current_uid)):
    assert_story_access(session, sid, uid, "viewer")
    row = get_feedback(session, sid, fid)
    row.notes = [*row.notes, {"author_id": uid, "body": data.body, "at": datetime.now(timezone.utc).isoformat()}]
    session.commit()
    return feedback_dict(row)
