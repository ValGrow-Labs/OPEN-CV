"""Embedding the scan in a shop's website: which origins may frame it and receive its result."""

import pytest
from fastapi.testclient import TestClient

from glovesize import embed
from glovesize.api import app


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def test_no_origins_by_default(monkeypatch):
    monkeypatch.delenv(embed.ENV, raising=False)
    assert embed.embed_origins() == []
    assert embed.frame_ancestors() == "frame-ancestors 'self'"


def test_origins_are_normalised(monkeypatch):
    monkeypatch.setenv(
        embed.ENV,
        " https://Shop.Example.com/ ,https://www.example.co.in:8443,https://shop.example.com,http://localhost:5173",
    )
    assert embed.embed_origins() == [
        "https://shop.example.com",
        "https://www.example.co.in:8443",
        "http://localhost:5173",
    ]
    assert embed.frame_ancestors() == (
        "frame-ancestors 'self' https://shop.example.com https://www.example.co.in:8443 http://localhost:5173"
    )


@pytest.mark.parametrize(
    "bad",
    [
        "shop.example.com",
        "http://shop.example.com",
        "https://shop.example.com/cart",
        "https://*.example.com",
        "*",
        "https://",
    ],
)
def test_a_mistyped_origin_is_refused(monkeypatch, bad):
    monkeypatch.setenv(embed.ENV, bad)
    with pytest.raises(ValueError, match="is not an origin"):
        embed.embed_origins()


def test_config_lists_the_origins(monkeypatch, client):
    monkeypatch.setenv(embed.ENV, "https://shop.example.com")
    assert client.get("/api/config").json()["embed_origins"] == ["https://shop.example.com"]


def test_pages_may_be_framed_only_by_registered_sites(monkeypatch, client):
    monkeypatch.setenv(embed.ENV, "https://shop.example.com")
    r = client.get("/some/page")
    assert r.headers["content-security-policy"] == "frame-ancestors 'self' https://shop.example.com"
    # The API itself is not a page: no frame policy is added to it.
    assert "content-security-policy" not in client.get("/api/health").headers


def test_a_bad_origin_fails_startup(monkeypatch):
    monkeypatch.setenv(embed.ENV, "shop.example.com")
    with pytest.raises(ValueError), TestClient(app):
        pass
