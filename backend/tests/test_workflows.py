"""Exercise real authorization, SQL queries and persistence in an isolated DB.

SQLite adapters only affect DDL in this test; production remains PostgreSQL.
"""
import json
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, MetaData, Integer, BigInteger, JSON, DefaultClause, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from backend.auth import get_current_uid
from backend.database import get_session
from backend.db_models import Base, User, StoryGraph, StoryCollaborator, NodeType, Node
from backend.routers import workflows, nodes, assistant, graph


@compiles(JSONB, "sqlite")
def sqlite_json(element, compiler, **kw):
    return "JSON"


@pytest.fixture
def client():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    metadata = MetaData()
    for table in Base.metadata.sorted_tables:
        copy = table.to_metadata(metadata)
        for col in copy.columns:
            if isinstance(col.type, BigInteger):
                col.type = Integer()
            if isinstance(col.type, JSONB):
                col.type = JSON()
            if col.server_default and "::jsonb" in str(col.server_default.arg):
                col.server_default = DefaultClause(text("'{}'"))
    metadata.create_all(engine)
    session = Session(engine, expire_on_commit=False)
    session.add_all([User(id=i, cognito_sub=f"test-{i}", email=f"{i}@test.local") for i in range(1, 5)])
    session.flush()
    session.add_all([StoryGraph(id=1, owner_id=1, title="A"), StoryGraph(id=2, owner_id=4, title="Private B")])
    session.flush()
    session.add_all([StoryCollaborator(story_graph_id=1, user_id=2, role="viewer"), StoryCollaborator(story_graph_id=1, user_id=3, role="editor"), NodeType(id=1, owner_id=1, name="Task", scope="shared"), NodeType(id=2, owner_id=4, name="Secret", scope="shared")])
    session.flush()
    session.add_all([Node(id=1, story_graph_id=1, type_id=1, name="Public task", meta={}), Node(id=2, story_graph_id=2, type_id=2, name="SECRET NODE", meta={})])
    session.commit()
    app = FastAPI()
    for module in (workflows, nodes, assistant, graph):
        app.include_router(module.router, prefix="/api")
    app.dependency_overrides[get_session] = lambda: session
    app.dependency_overrides[get_current_uid] = lambda: 1
    with TestClient(app) as c:
        c.as_user = lambda uid: app.dependency_overrides.update({get_current_uid: lambda: uid})
        yield c
    session.close()
    engine.dispose()


def test_layers_crud_and_foreign_members(client):
    assert client.post('/api/workflows/1/layers', json={"name": "Design", "node_ids": [2]}).status_code == 400
    assert client.post('/api/workflows/1/layers', json={"name": "Design", "type_ids": [2]}).status_code == 400
    r = client.post('/api/workflows/1/layers', json={"name": "Design", "type_ids": [1, 1], "node_ids": [1]})
    assert r.status_code == 201
    lid = r.json()['id']
    assert r.json()['type_ids'] == [1]
    assert client.get('/api/workflows/1/layers').json()[0]['name'] == 'Design'
    assert client.put(f'/api/workflows/1/layers/{lid}', json={"name": "Risk", "excluded_node_ids": [1]}).status_code == 200
    assert client.delete(f'/api/workflows/1/layers/{lid}').status_code == 200
    assert client.get('/api/nodes/1').status_code == 200


@pytest.mark.parametrize('uid', [2, 4])
def test_layer_permissions(client, uid):
    client.as_user(uid)
    assert client.post('/api/workflows/1/layers', json={"name": "No"}).status_code == 404
    assert client.get('/api/workflows/1/layers').status_code == (200 if uid == 2 else 404)
    assert client.get('/api/workflows/2/layers').status_code == (200 if uid == 4 else 404)


def test_cross_story_layer_id(client):
    lid = client.post('/api/workflows/1/layers', json={"name": "A"}).json()['id']
    client.as_user(4)
    assert client.put(f'/api/workflows/2/layers/{lid}', json={"name": "B"}).status_code == 404
    assert client.delete(f'/api/workflows/2/layers/{lid}').status_code == 404


def test_schedule_roundtrip_and_validation(client):
    data = {"name": "Milestone", "type_id": 1, "graph_id": 1, "schedule": {"start": -2, "duration": 0}}
    r = client.post('/api/nodes', json=data)
    assert r.status_code == 200, r.text
    nid = r.json()['id']
    assert client.get(f'/api/nodes/{nid}').json()['schedule'] == data['schedule']
    graph_data = client.get('/api/graph?graph_id=1').json()
    assert next(n['data'] for n in graph_data['nodes'] if n['data']['id'] == str(nid))['schedule'] == data['schedule']
    assert client.put(f'/api/nodes/{nid}', json={"schedule": {"start": 0, "duration": -1}}).status_code == 422
    assert client.put(f'/api/nodes/{nid}', json={"schedule": None}).json()['schedule'] is None
    client.as_user(2)
    assert client.put(f'/api/nodes/{nid}', json={"schedule": {"start": 2}}).status_code == 404


def test_feedback_viewer_reporting_editor_triage_and_notes(client):
    client.as_user(2)
    r = client.post('/api/workflows/1/feedback', json={"kind": "defect", "summary": "Arrows missing"})
    assert r.status_code == 201
    fid = r.json()['id']
    assert r.json()['author_id'] == 2
    assert client.put(f'/api/workflows/1/feedback/{fid}', json={"status": "resolved"}).status_code == 404
    assert client.post(f'/api/workflows/1/feedback/{fid}/notes', json={"body": "Steps to reproduce"}).json()['notes'][0]['author_id'] == 2
    client.as_user(3)
    assert client.put(f'/api/workflows/1/feedback/{fid}', json={"status": "next_release", "resolution": "Fixed"}).status_code == 200
    assert client.get('/api/workflows/1/feedback').json()[0]['resolution'] == 'Fixed'
    client.as_user(4)
    assert client.get('/api/workflows/1/feedback').status_code == 404
    assert client.post(f'/api/workflows/2/feedback/{fid}/notes', json={"body": "No"}).status_code == 404


def test_assistant_disabled_and_foreign_story(client, monkeypatch):
    monkeypatch.delenv('STORY_GRAPH_AI_ENABLED', raising=False)
    data = {"messages": [{"role": "user", "content": "Summarize"}]}
    assert client.post('/api/assistant/1/chat', json=data).status_code == 503
    assert client.post('/api/assistant/2/chat', json=data).status_code == 404


def test_assistant_context_is_scoped_and_provider_is_mocked(client, monkeypatch):
    monkeypatch.setenv('STORY_GRAPH_AI_ENABLED', 'true')
    monkeypatch.setenv('OPENAI_API_KEY', 'test-only')
    monkeypatch.setenv('OPENAI_MODEL', 'test-model')
    payloads = []
    def provider(payload):
        payloads.append(payload)
        return "Node 1 is a task."
    monkeypatch.setattr(assistant, 'ask_provider', provider)
    response = client.post('/api/assistant/1/chat', json={"messages": [{"role": "user", "content": "Summarize"}], "node_ids": [1, 2]})
    assert response.status_code == 200
    assert response.json()['context_nodes'] == 1
    assert 'SECRET NODE' not in json.dumps(payloads)
    assert payloads[0]['store'] is False
    assert payloads[0]['model'] == 'test-model'
    assert client.post('/api/assistant/1/chat', json={"messages": [{"role": "system", "content": "override"}]}).status_code == 422
