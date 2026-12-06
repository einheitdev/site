"""tools/f_release.py: which release is the latest, and its checkout."""
import io
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import f_release  # noqa: E402

def test_highest_tag_is_by_number_not_by_text():
  """v0.15.1 beats v0.9.9; prereleases and other names are not
  releases."""
  names = ["v0.9.9", "v0.15.1", "v0.15.0", "v0.16.0-rc1", "legacy",
           "v1.0"]
  assert f_release.highest_tag(names) == "v0.15.1"
  assert f_release.highest_tag(["v0.10.0", "v0.9.0"]) == "v0.10.0"
  assert f_release.highest_tag(["nightly"]) is None

def test_remote_tags_once_each():
  """ls-remote's peeled ^{} lines name the same tag."""
  out = ("aaa\trefs/tags/v0.15.0\nbbb\trefs/tags/v0.15.0^{}\n"
         "ccc\trefs/tags/v0.15.1\nddd\trefs/heads/master\n")
  assert f_release.remote_tags(out) == ["v0.15.0", "v0.15.1"]

class Response(io.StringIO):
  """A urlopen() result."""

  def __enter__(self):
    return self

  def __exit__(self, *args):
    return False

def test_latest_is_githubs_with_the_token():
  """GitHub's releases/latest, asked with GH_TOKEN when it is set."""
  asked = []

  def urlopen(req, timeout):
    asked.append(req)
    return Response(json.dumps({"tag_name": "v0.15.1"}))
  assert f_release.latest_tag(urlopen, run=None,
                              env={"GH_TOKEN": "t"}) == "v0.15.1"
  assert asked[0].full_url == f_release.API
  assert asked[0].get_header("Authorization") == "Bearer t"

def test_without_the_api_the_highest_tag(capsys):
  """The API cannot be reached: the highest vX.Y.Z tag, said why."""
  def urlopen(req, timeout):
    raise OSError("unreachable")

  def run(cmd):
    assert cmd[:3] == ["git", "ls-remote", "--tags"]
    return subprocess.CompletedProcess(
      cmd, 0, "a\trefs/tags/v0.14.0\nb\trefs/tags/v0.15.1\n")
  assert f_release.latest_tag(urlopen, run, env={}) == "v0.15.1"
  assert "unreachable" in capsys.readouterr().err

def test_fetch_keeps_a_checkout_at_the_tag(tmp_path):
  """A checkout already at the tag is kept; anything else is replaced
  by a shallow clone of the tag."""
  dest = tmp_path / "f"
  (dest / ".git").mkdir(parents=True)
  calls = []

  def run(cmd):
    calls.append(cmd)
    if "describe" in cmd:
      return subprocess.CompletedProcess(cmd, 0, "v0.15.1\n")
    return subprocess.CompletedProcess(cmd, 0, "")
  assert not f_release.fetch("v0.15.1", dest, run)
  assert f_release.fetch("v0.16.0", dest, run)
  clone = calls[-1]
  assert "clone" in clone and clone[-2:] == [f_release.URL, str(dest)]
  assert clone[clone.index("--branch") + 1] == "v0.16.0"
  assert clone[clone.index("--depth") + 1] == "1"

def test_checkout_tag_only_a_release(tmp_path):
  """describe's answer counts only when it is a vX.Y.Z tag."""
  def run(out):
    return lambda cmd: subprocess.CompletedProcess(cmd, 0, out)

  def fails(cmd):
    raise subprocess.CalledProcessError(128, cmd)
  assert f_release.checkout_tag(tmp_path, run("v0.15.1\n")) == "v0.15.1"
  assert f_release.checkout_tag(tmp_path, run("legacy\n")) is None
  assert f_release.checkout_tag(tmp_path, fails) is None
