#!/usr/bin/env python3
"""Send your recent Garmin workouts to the SUFFERFEST 2027 leaderboard.

You run this yourself, with your own Garmin key. The key goes to Garmin and nowhere else;
the leaderboard only receives the workout files. Needs Python 3.9+, nothing to install.

  1. Garmin Connect on the web > Settings > Personal API Key > Create Key
  2. python3 garmin_sync.py --setup
  3. python3 garmin_sync.py            (run it whenever, or on a schedule: see README)
"""
import argparse, datetime as dt, getpass, json, os, pathlib, sys, time
import urllib.error, urllib.parse, urllib.request

GARMIN = os.environ.get("GARMIN_BASE", "https://personal.connectapi.garmin.com")
CONFIG = pathlib.Path(os.environ.get("SUFFER_CONFIG", pathlib.Path.home() / ".suffer-fest.json"))
AGENT = "suffer-fest-sync/1.0"


def call(url, *, method="GET", headers=None, data=None):
    req = urllib.request.Request(url, method=method, data=data, headers={"User-Agent": AGENT, "Accept": "*/*", **(headers or {})})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def save(cfg):
    CONFIG.touch(mode=0o600, exist_ok=True)
    CONFIG.write_text(json.dumps(cfg))
    try:
        CONFIG.chmod(0o600)
    except OSError:
        pass


def setup():
    link = input("Your personal leaderboard link: ").strip()
    if "#" not in link:
        sys.exit("That link is missing the part after the #. Copy it again from your page.")
    page, token = link.split("#", 1)
    parts = urllib.parse.urlsplit(page)
    key = getpass.getpass("Your Garmin Personal API key (hidden as you paste): ").strip()
    save({"site": f"{parts.scheme}://{parts.netloc}", "token": token, "garmin_key": key, "sent": []})
    print(f"Saved to {CONFIG}. Now run: python3 garmin_sync.py")


def garmin_token(cfg):
    if cfg.get("access") and cfg.get("access_until", 0) > time.time():
        return cfg["access"]
    raw = call(f"{GARMIN}/personalapitoken-service/personal-api/personal-api-key/token", method="POST",
               data=b"", headers={"Authorization": f"ApiKey {cfg['garmin_key']}"})
    cfg["access"] = raw.decode().strip().strip('"')
    cfg["access_until"] = time.time() + 20 * 3600  # Garmin tokens last 24 hours
    save(cfg)
    return cfg["access"]


def sync(cfg, days):
    auth = {"Authorization": f"Bearer {garmin_token(cfg)}"}
    since = (dt.date.today() - dt.timedelta(days=days)).isoformat()
    sent, start, new = set(cfg.get("sent", [])), 0, 0
    while True:
        q = urllib.parse.urlencode({"start": start, "limit": 20, "startDate": since})
        page = json.loads(call(f"{GARMIN}/activitylist-service/activities/search/activities?{q}", headers=auth) or b"[]")
        for a in page:
            aid = a["activityId"]
            if aid in sent:
                continue
            try:
                blob = call(f"{GARMIN}/download-service/files/activity/{aid}", headers=auth)
                res = json.loads(call(f"{cfg['site']}/api/ingest/file", method="POST", data=blob, headers={
                    "Authorization": f"Bearer {cfg['token']}", "X-Source": "garmin", "Content-Type": "application/octet-stream"}))
                print(f"{res['date']}  {res['type']}: {res['z2']} min zone 2, {res['z3']} min zone 3+")
                new += 1
            except urllib.error.HTTPError as e:
                # 400/404: typed into Garmin by hand, so there is no file to score. Anything else: stop.
                if e.code not in (400, 404):
                    raise
                print(f"Skipped {a.get('activityName') or aid}: no usable file. Add it by hand on your page.")
            sent.add(aid)
            cfg["sent"] = sorted(sent)[-500:]
            save(cfg)
            time.sleep(1)  # go easy on Garmin
        if len(page) < 20:
            break
        start += 20
    print(f"Done. {new} new workout{'' if new == 1 else 's'}.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Send Garmin workouts to SUFFERFEST 2027")
    p.add_argument("--setup", action="store_true")
    p.add_argument("--days", type=int, default=7, help="how far back to look (default 7)")
    args = p.parse_args()
    if args.setup:
        setup()
    elif not CONFIG.exists():
        sys.exit("Run this first: python3 garmin_sync.py --setup")
    else:
        try:
            sync(json.loads(CONFIG.read_text()), args.days)
        except urllib.error.HTTPError as e:
            who = "Garmin" if "garmin" in e.url else "The leaderboard"
            hint = {401: "check the key or link, then run --setup again", 403: "check the key, then run --setup again",
                    429: "too many requests, try again later"}.get(e.code, "try again later")
            sys.exit(f"{who} answered {e.code}: {hint}.")
        except urllib.error.URLError as e:
            sys.exit(f"Couldn't connect: {e.reason}")
