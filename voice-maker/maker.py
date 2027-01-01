"""The voice maker: fetches the lines that hold a name, a title or a time from the app, makes them with the free model
Svara-TTS on this computer, listens to each one, and sends it back. See README.md. Nothing goes anywhere but to the app.

    python maker.py            runs until the window is closed
    python maker.py --once     until nothing waits
    python maker.py --key      asks for the key anew
"""
import ctypes, difflib, getpass, http.client, io, json, os, re, secrets, socket, subprocess, sys, time, unicodedata, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
os.environ["HF_HUB_OFFLINE"] = "1"  # the models are files here: nothing is fetched
SITE = os.environ.get("VOICE_SITE", "").rstrip("/")
KEY_FILE = os.path.join(os.environ.get("LOCALAPPDATA", HERE), "ExecutiveSuiteVoice", "key.bin")
LLAMA = os.path.join(HERE, "llama", "llama-server.exe")
MODEL = os.path.join(HERE, "svara", "svara-tts-v1.Q6_K.gguf")
PORT = 8177
NAMES = {"ml": "Malayalam (Male)", "en": "English (Indian) (Male)"}
EARS = {"en": os.path.join(HERE, "ears-en"), "ml": os.path.join(HERE, "ears-ml")}
LOUD = {"fear": -17.5, "happy": -19, "clear": -21}
#: Under this the words were not heard back: the app keeps its general line.
GOOD = 0.6
FINE = 0.88
IDLE_S = 600
WAIT_S = 20


def is_line(s) -> bool:
    """What one line of the app may hold: no sign the voice model reads as an order."""
    return isinstance(s, str) and 0 < len(s) <= 300 and all(c in " .,!?'&/:-\u200c\u200d" or unicodedata.category(c)[0] in "LMN" for c in s)


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


# ---- the key: locked with this Windows login ----
class Blob(ctypes.Structure):
    _fields_ = [("n", ctypes.c_uint32), ("p", ctypes.POINTER(ctypes.c_char))]


def dpapi(data: bytes, lock: bool) -> bytes:
    buf = ctypes.create_string_buffer(data, len(data))
    a, b = Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), Blob()
    f = ctypes.windll.crypt32.CryptProtectData if lock else ctypes.windll.crypt32.CryptUnprotectData
    if not f(ctypes.byref(a), None, None, None, None, 0, ctypes.byref(b)):
        raise OSError("The key cannot be opened with this Windows login.")
    out = ctypes.string_at(b.p, b.n)
    ctypes.windll.kernel32.LocalFree(b.p)
    return out


def key(again: bool) -> str:
    if os.environ.get("VOICE_KEY"):
        return os.environ["VOICE_KEY"]
    if not again and os.path.exists(KEY_FILE):
        with open(KEY_FILE, "rb") as f:
            return dpapi(f.read(), False).decode()
    print("Paste the key of the voice program, then press Enter (nothing is shown while you paste).")
    k = getpass.getpass("Key: ").strip()
    if not re.fullmatch(r"esv_[A-Za-z0-9_-]{43}", k):
        sys.exit("That is not a key of the app.")
    os.makedirs(os.path.dirname(KEY_FILE), exist_ok=True)
    with open(KEY_FILE, "wb") as f:
        f.write(dpapi(k.encode(), True))
    return k


# ---- the app ----
class NoRedirect(urllib.request.HTTPRedirectHandler):
    """The key goes to the app's own address and nowhere it might point to."""

    def redirect_request(self, *a, **k):
        return None


APP = urllib.request.build_opener(NoRedirect)


def ask(k: str, method: str, path: str = "", body: bytes | None = None):
    r = urllib.request.Request(f"{SITE}/api/voice-maker{path}", body, {"Authorization": f"Bearer {k}", "Content-Type": "audio/mpeg" if body else "text/plain"}, method=method)
    with APP.open(r, timeout=60) as a:
        return a.status, a.read(100_000)


# ---- the voice ----
def tie(process):
    """The voice model ends with this program, however it ends (also when the window is closed)."""
    class Limits(ctypes.Structure):
        _fields_ = [("a", ctypes.c_int64 * 2), ("flags", ctypes.c_uint32), ("b", ctypes.c_size_t * 2), ("c", ctypes.c_uint32), ("d", ctypes.c_size_t), ("e", ctypes.c_uint32 * 2), ("io", ctypes.c_uint64 * 6), ("m", ctypes.c_size_t * 4)]

    k = ctypes.windll.kernel32
    k.CreateJobObjectW.restype = ctypes.c_void_p
    job = k.CreateJobObjectW(None, None)
    x = Limits(flags=0x2000)
    if not k.SetInformationJobObject(ctypes.c_void_p(job), 9, ctypes.byref(x), ctypes.sizeof(x)) or not k.AssignProcessToJobObject(ctypes.c_void_p(job), ctypes.c_void_p(int(process._handle))):
        process.terminate()
        raise RuntimeError("The voice model cannot be tied to this program.")
    return job


class Voice:
    server = None
    job = None
    pin = secrets.token_urlsafe(24)
    snac = None
    ears: dict = {}

    def up(self):
        import torch
        if self.snac is None:
            if not hasattr(torch.jit, "script"):
                torch.jit.script = lambda f: f
            from snac import SNAC
            self.snac = SNAC.from_pretrained(os.path.join(HERE, "snac").replace("\\", "/")).eval()
        if self.server is None or self.server.poll() is not None:
            with socket.socket() as s:
                if s.connect_ex(("127.0.0.1", PORT)) == 0:
                    raise RuntimeError(f"Port {PORT} is used by another program.")
            quiet = subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS
            self.server = subprocess.Popen([LLAMA, "-m", MODEL, "--port", str(PORT), "--host", "127.0.0.1", "-c", "4096", "-t", "4", "-np", "1", "--no-slots", "--api-key", self.pin], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=quiet)
            old, self.job = self.job, tie(self.server)
            if old:
                ctypes.windll.kernel32.CloseHandle(ctypes.c_void_p(old))
            for _ in range(120):
                try:
                    if json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=2)).get("status") == "ok":
                        return
                except OSError:
                    pass
                if self.server.poll() is not None:
                    raise RuntimeError("The voice model does not start.")
                time.sleep(1)
            raise RuntimeError("The voice model does not answer.")

    def down(self):
        if self.server:
            self.server.terminate()
            self.server.wait(20)
        self.server, self.snac, self.ears = None, None, {}
        import gc
        gc.collect()

    def post(self, path, body):
        r = urllib.request.Request(f"http://127.0.0.1:{PORT}{path}", json.dumps(body).encode(), {"Content-Type": "application/json", "Authorization": f"Bearer {self.pin}"})
        with urllib.request.urlopen(r, timeout=900) as a:
            return json.load(a)

    def say(self, line, seed):
        """The sound as numbers at 24 kHz, or None when the model lost its way."""
        import torch
        words = self.post("/tokenize", {"content": f'{NAMES[line["locale"]]}: {line["text"]} <{line["feel"]}>', "add_special": False})["tokens"]
        r = self.post("/completion", {"prompt": [128259, 128000, 156939] + words + [128009, 128260, 128261, 128257], "n_predict": 1600, "temperature": 0.7, "top_p": 0.9, "top_k": 40, "repeat_penalty": 1.1, "repeat_last_n": 64, "seed": seed, "return_tokens": True, "special": True})
        tk = r["tokens"]
        if 128258 not in tk:
            return None
        codes = []
        for i, x in enumerate([x for x in tk[: tk.index(128258)] if 128266 <= x < 128266 + 7 * 4096]):
            v = x - 128266 - (i % 7) * 4096
            if not 0 <= v < 4096:
                return None
            codes.append(v)
        n = len(codes) // 7
        if n < 4:
            return None
        f = [codes[i * 7 : i * 7 + 7] for i in range(n)]
        layers = [[x[0] for x in f], [y for x in f for y in (x[1], x[4])], [y for x in f for y in (x[2], x[3], x[5], x[6])]]
        with torch.inference_mode():
            return self.snac.decode([torch.tensor(z)[None] for z in layers])[0, 0].numpy()

    def heard(self, a, line) -> float:
        """How much of the line is heard back, 0 to 1."""
        import torch, torchaudio
        from transformers import AutoProcessor, WhisperForConditionalGeneration
        lang = line["locale"]
        if lang not in self.ears:
            self.ears = {lang: (AutoProcessor.from_pretrained(EARS["en"], local_files_only=True), WhisperForConditionalGeneration.from_pretrained(EARS[lang], local_files_only=True, dtype=torch.float32, use_safetensors=True).eval())}
        p, m = self.ears[lang]
        x = torchaudio.functional.resample(torch.tensor(a), 24000, 16000).numpy()
        with torch.inference_mode():
            o = m.generate(p(x, sampling_rate=16000, return_tensors="pt").input_features, language=lang, task="transcribe", max_new_tokens=200)
        return difflib.SequenceMatcher(None, plain(line["text"], lang), plain(p.batch_decode(o, skip_special_tokens=True)[0], lang), autojunk=False).ratio()


CHILLU = str.maketrans({"ൺ": "ണ", "ൻ": "ന", "ർ": "ര", "ൽ": "ല", "ൾ": "ള", "\u0d4d": None})


def plain(s: str, lang: str) -> str:
    s = unicodedata.normalize("NFC", s).lower()
    return re.sub(r"[^\u0d00-\u0d7f0-9a-z]", "", s.translate(CHILLU)) if lang == "ml" else re.sub(r"[^a-z0-9]", "", s)


def mp3(a, feel: str) -> bytes:
    import numpy as np, soundfile as sf
    r = 24000
    w = int(r * 0.02)
    e = np.array([np.sqrt((a[i : i + w] ** 2).mean()) for i in range(0, len(a) - w, w)])
    on = np.where(e > e.max() * 0.02)[0]
    a = a[max(0, on[0] * w - int(0.05 * r)) : on[-1] * w + int(0.18 * r)].astype("float64")
    a = a * min(10 ** (LOUD[feel] / 20) / np.sqrt((a**2).mean()), 0.95 / abs(a).max())
    k = int(0.01 * r)
    a[:k] *= np.linspace(0, 1, k)
    k = int(0.06 * r)
    a[-k:] *= np.linspace(1, 0, k)
    out = io.BytesIO()
    sf.write(out, a.astype("float32"), r, format="MP3", bitrate_mode="CONSTANT", compression_level=0.75)
    return out.getvalue()


def make(voice: Voice, line) -> bytes | None:
    if line["locale"] not in NAMES or line["feel"] not in LOUD or not is_line(line["text"]):
        return None
    voice.up()
    best, score = None, 0.0
    # Another try of the same line has other seeds: the same ones would say the same.
    for seed in (x + 100 * (int(line.get("tries", 1)) - 1) for x in (7, 11, 21)):
        a = voice.say(line, seed)
        if a is None:
            continue
        s = voice.heard(a, line)
        if s > score:
            best, score = a, s
        if s >= FINE:
            break
    # The words themselves stay out of the window: only how well they were heard.
    log("line made" if score >= GOOD else "not clear enough, left out", f"{score:.2f}")
    return mp3(best, line["feel"]) if best is not None and score >= GOOD else None


def main():
    if not SITE.startswith("https://") and not re.match(r"http://(localhost|127\.0\.0\.1)(:\d+)?$", SITE):
        sys.exit("Put the address of the app in start.cmd: set VOICE_SITE=https://...")
    # One maker on this computer.
    one = ctypes.windll.kernel32.CreateMutexW(None, False, "ExecutiveSuiteVoiceMaker")
    if ctypes.windll.kernel32.GetLastError() == 183:
        sys.exit("The voice maker is running already.")
    k = key("--key" in sys.argv)
    voice, last, ready = Voice(), time.time(), False
    log("Voice maker started. Close this window to stop it.")
    try:
        while True:
            try:
                if not ready:
                    # Before a line is taken: one that is taken and not made is lost for a while.
                    voice.up()
                    ready = True
                status, body = ask(k, "POST")
                if status == 200:
                    line = json.loads(body)
                    sound = make(voice, line)
                    if sound:
                        ask(k, "PUT", f'?id={line["id"]}', sound)
                    last = time.time()
                    continue
                if "--once" in sys.argv:
                    return
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    log("The app does not know this key. Make a new one there and start with --key.")
                    time.sleep(300)
                elif e.code != 409:
                    log("The app answered", e.code)
            except (OSError, ValueError, RuntimeError, http.client.HTTPException) as e:
                ready = False
                log("Not now:", type(e).__name__, "" if isinstance(e, OSError) else e)
            if voice.server and time.time() - last > IDLE_S:
                voice.down()
                log("Nothing to do: the model rests.")
            time.sleep(WAIT_S)
    except KeyboardInterrupt:
        pass
    finally:
        voice.down()
        del one


if __name__ == "__main__":
    main()
