# The voice maker

Makes the lines of Chemban that hold a name, a title, a place or a time, with the same voice as the fixed ones. It runs on
a Windows computer of the office (16 GB memory, about 8 GB of disk), because the server is too small for the model. While
it does not run, Chemban says the general line, and the name stands in the bubble.

- **It asks the app** every 20 seconds (`/api/voice-maker`), makes one line at a time and sends the MP3 back. The computer
  opens no port. The model rests after ten minutes without work.
- **It listens to itself:** a speech reader checks each recording; one that is not understood is not sent.
- **The key** is made by the Global Admin under System configuration, shown once, and kept here locked with the Windows
  login. "Remove the voice key" there shuts this program out at once.
- **No other company** gets a word: the models are files on this computer.

Do not copy this file to that computer. The folder it runs from holds `maker.py`, `start.cmd`, `env/` (Python 3.13 with torch, torchaudio, transformers, snac,
soundfile), `llama/` (llama.cpp), `ears-en/` (openai/whisper-large-v3-turbo, MIT), `ears-ml/`
(Suhail1011/whisper-large-v3-turbo-malayalam, Apache 2.0), `svara/svara-tts-v1.Q6_K.gguf` (kenpath/svara-tts-v1, Apache 2.0) and `snac/`
(hubertsiuzdak/snac_24khz, MIT).
Start: `start.cmd`, with the address of the app in its line `set VOICE_SITE=https://...` (not kept in the repository).
