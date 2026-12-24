"""LAUNCH-001: the SMSAPI.pl adapter. No test ever reaches the network."""

import io
import json
import urllib.error
import urllib.parse

import pytest

from app.core.config import InsecureConfigurationError, Settings, settings, validate_security_config
from app.modules.events import providers

TOKEN = "synthetic-token-not-a-secret"


@pytest.fixture
def smsapi(monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "smsapi")
    monkeypatch.setattr(settings, "smsapi_token", TOKEN)
    monkeypatch.setattr(settings, "smsapi_sender", "Homies")
    calls = []

    def answer(with_):
        def urlopen(request, timeout):
            calls.append((request, timeout))
            if isinstance(with_, Exception):
                raise with_
            return io.BytesIO(with_ if isinstance(with_, bytes) else json.dumps(with_).encode())
        monkeypatch.setattr(providers.urllib.request, "urlopen", urlopen)
        return providers.channel_for("sms").send("+48600100200", "temat", "Kod: 123456", "sign-in:1")
    answer.calls = calls
    return answer


def test_a_message_goes_out_once_with_the_token_in_the_header(smsapi):
    assert smsapi({"count": 1, "list": [{"id": "1", "status": "QUEUE", "error": None}]}).ok
    request, timeout = smsapi.calls[0]
    fields = dict(urllib.parse.parse_qsl(request.data.decode()))
    assert request.full_url == "https://api.smsapi.pl/sms.do" and timeout == 10
    assert request.get_header("Authorization") == f"Bearer {TOKEN}" and TOKEN not in request.data.decode()
    assert (fields["to"], fields["message"], fields["from"]) == ("48600100200", "Kod: 123456", "Homies")
    assert fields["check_idx"] == "1" and fields["idx"].isalnum()


@pytest.mark.parametrize("reply, ok, transient", [
    ({"error": 53, "message": "idx"}, True, False),   # accepted earlier: a retry is not a second SMS
    ({"error": 13, "message": "x"}, False, False), ({"error": 101, "message": "x"}, False, False),
    ({"error": 103, "message": "x"}, False, False), ({"error": 200, "message": "x"}, False, True),
    ({"count": 0, "list": []}, False, False), (["?"], False, False), (b"<html>", False, True),
    (TimeoutError("48600100200"), False, True),
    (urllib.error.URLError("48600100200"), False, True),
    (urllib.error.HTTPError("u", 401, "48600100200", {}, None), False, False),
    (urllib.error.HTTPError("u", 503, "x", {}, None), False, True),
])
def test_answers_are_classified_and_leak_nothing(smsapi, reply, ok, transient):
    result = smsapi(reply)
    assert (result.ok, result.transient) == (ok, transient)
    assert "600100200" not in result.error and TOKEN not in result.error


def test_a_deployment_without_its_credentials_refuses_to_start():
    base = dict(env="production", jwt_secret="j" * 40, webhook_secret="w" * 40,
                database_url="postgresql+psycopg://app:strong@db.internal:5432/homies_prod")
    validate_security_config(Settings(**base))
    for extra in ({"sms_provider": "smsapi"}, {"email_provider": "smtp", "smtp_host": "h"},
                  {"email_provider": "smtp", "smtp_password": "p" * 12}):
        with pytest.raises(InsecureConfigurationError):
            validate_security_config(Settings(**base, **extra))
    validate_security_config(Settings(**base, sms_provider="smsapi", smsapi_token="t" * 20))
