// xodos-audio.exe — captura o som de UM programa (e dos processos filhos dele) usando o
// "process loopback" do Windows 10 2004+ / Windows 11, e escreve PCM no stdout:
// 48000 Hz, 2 canais, 16 bits, little-endian.
//
//   xodos-audio.exe --hwnd <janela>       só o som do programa dono da janela (ex.: o jogo)
//   xodos-audio.exe --pid <processo>      só o som desse processo
//   xodos-audio.exe --exclude-pid <proc>  o som do computador todo MENOS esse processo (ex.: o próprio Xodó'S)
//
// Mensagens para o app vão no stderr: "OK" quando começa, "ERR <motivo>" se falhar.

#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <objidl.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <stdio.h>
#include <stdlib.h>
#include <io.h>
#include <fcntl.h>
#include <wchar.h>

// Estruturas do Windows SDK (audioclientactivationparams.h), declaradas aqui para não depender da versão do SDK.
enum XD_ACTIVATION_TYPE { XD_ACTIVATION_DEFAULT = 0, XD_ACTIVATION_PROCESS_LOOPBACK = 1 };
enum XD_LOOPBACK_MODE { XD_INCLUDE_TREE = 0, XD_EXCLUDE_TREE = 1 };
struct XD_PROCESS_LOOPBACK_PARAMS { DWORD TargetProcessId; XD_LOOPBACK_MODE ProcessLoopbackMode; };
struct XD_ACTIVATION_PARAMS { XD_ACTIVATION_TYPE ActivationType; union { XD_PROCESS_LOOPBACK_PARAMS ProcessLoopbackParams; }; };
static const wchar_t* XD_PROCESS_LOOPBACK_DEVICE = L"VAD\\Process_Loopback";

static void fail(const char* what, HRESULT hr) {
  fprintf(stderr, "ERR %s 0x%08lx\n", what, (unsigned long)hr);
  fflush(stderr);
  ExitProcess(1);
}

// recebe o resultado da ativação (precisa ser "agile" para o Windows aceitar)
class Handler : public IActivateAudioInterfaceCompletionHandler, public IAgileObject {
  LONG ref = 1;
public:
  HANDLE done = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  HRESULT result = E_FAIL;
  IAudioClient* client = nullptr;
  virtual ~Handler() {}

  STDMETHODIMP QueryInterface(REFIID riid, void** ppv) override {
    if (!ppv) return E_POINTER;
    if (IsEqualIID(riid, __uuidof(IUnknown)) || IsEqualIID(riid, __uuidof(IActivateAudioInterfaceCompletionHandler))) {
      *ppv = static_cast<IActivateAudioInterfaceCompletionHandler*>(this); AddRef(); return S_OK;
    }
    if (IsEqualIID(riid, __uuidof(IAgileObject))) { *ppv = static_cast<IAgileObject*>(this); AddRef(); return S_OK; }
    *ppv = nullptr; return E_NOINTERFACE;
  }
  STDMETHODIMP_(ULONG) AddRef() override { return (ULONG)InterlockedIncrement(&ref); }
  STDMETHODIMP_(ULONG) Release() override { LONG r = InterlockedDecrement(&ref); if (!r) delete this; return (ULONG)r; }

  STDMETHODIMP ActivateCompleted(IActivateAudioInterfaceAsyncOperation* op) override {
    HRESULT hrActivate = E_FAIL;
    IUnknown* unk = nullptr;
    result = op->GetActivateResult(&hrActivate, &unk);
    if (SUCCEEDED(result)) result = hrActivate;
    if (SUCCEEDED(result) && unk) result = unk->QueryInterface(__uuidof(IAudioClient), (void**)&client);
    if (unk) unk->Release();
    SetEvent(done);
    return S_OK;
  }
};

int wmain(int argc, wchar_t** argv) {
  DWORD pid = 0;
  bool exclude = false;
  for (int i = 1; i + 1 < argc; i++) {
    if (!wcscmp(argv[i], L"--hwnd")) {
      HWND w = (HWND)(INT_PTR)_wcstoi64(argv[i + 1], nullptr, 10);
      if (w) GetWindowThreadProcessId(w, &pid);
    } else if (!wcscmp(argv[i], L"--pid")) {
      pid = (DWORD)wcstoul(argv[i + 1], nullptr, 10);
    } else if (!wcscmp(argv[i], L"--exclude-pid")) {
      pid = (DWORD)wcstoul(argv[i + 1], nullptr, 10);
      exclude = true;
    }
  }
  if (!pid) { fprintf(stderr, "ERR sem-programa\n"); return 2; }

  _setmode(_fileno(stdout), _O_BINARY);
  HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  if (FAILED(hr)) fail("com", hr);

  XD_ACTIVATION_PARAMS params = {};
  params.ActivationType = XD_ACTIVATION_PROCESS_LOOPBACK;
  params.ProcessLoopbackParams.TargetProcessId = pid;
  params.ProcessLoopbackParams.ProcessLoopbackMode = exclude ? XD_EXCLUDE_TREE : XD_INCLUDE_TREE;
  PROPVARIANT pv = {};
  pv.vt = VT_BLOB;
  pv.blob.cbSize = sizeof(params);
  pv.blob.pBlobData = (BYTE*)&params;

  Handler* handler = new Handler();
  IActivateAudioInterfaceAsyncOperation* op = nullptr;
  hr = ActivateAudioInterfaceAsync(XD_PROCESS_LOOPBACK_DEVICE, __uuidof(IAudioClient), &pv, handler, &op);
  if (FAILED(hr)) fail("windows-antigo", hr); // precisa do Windows 10 versão 2004 ou mais novo
  if (WaitForSingleObject(handler->done, 10000) != WAIT_OBJECT_0) fail("ativar-demorou", E_FAIL);
  if (FAILED(handler->result) || !handler->client) fail("ativar", handler->result);
  IAudioClient* client = handler->client;

  WAVEFORMATEX wf = {};
  wf.wFormatTag = WAVE_FORMAT_PCM;
  wf.nChannels = 2;
  wf.nSamplesPerSec = 48000;
  wf.wBitsPerSample = 16;
  wf.nBlockAlign = wf.nChannels * wf.wBitsPerSample / 8;
  wf.nAvgBytesPerSec = wf.nSamplesPerSec * wf.nBlockAlign;
  hr = client->Initialize(AUDCLNT_SHAREMODE_SHARED,
    AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
    200000 /* 20 ms */, 0, &wf, nullptr);
  if (FAILED(hr)) fail("iniciar", hr);

  HANDLE ready = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  hr = client->SetEventHandle(ready);
  if (FAILED(hr)) fail("evento", hr);
  IAudioCaptureClient* capture = nullptr;
  hr = client->GetService(__uuidof(IAudioCaptureClient), (void**)&capture);
  if (FAILED(hr)) fail("captura", hr);
  hr = client->Start();
  if (FAILED(hr)) fail("start", hr);

  // se o programa escolhido fechar, a captura termina sozinha
  HANDLE target = exclude ? nullptr : OpenProcess(SYNCHRONIZE, FALSE, pid);

  fprintf(stderr, "OK\n");
  fflush(stderr);

  static BYTE silence[48000 * 4];
  for (;;) {
    WaitForSingleObject(ready, 500);
    if (target && WaitForSingleObject(target, 0) == WAIT_OBJECT_0) { fprintf(stderr, "ERR programa-fechou\n"); break; }
    UINT32 packet = 0;
    while (SUCCEEDED(capture->GetNextPacketSize(&packet)) && packet) {
      BYTE* data = nullptr;
      UINT32 frames = 0;
      DWORD flags = 0;
      if (FAILED(capture->GetBuffer(&data, &frames, &flags, nullptr, nullptr))) break;
      const BYTE* src = (flags & AUDCLNT_BUFFERFLAGS_SILENT) || !data ? silence : data;
      size_t bytes = (size_t)frames * wf.nBlockAlign;
      if (bytes > sizeof(silence) && src == silence) bytes = sizeof(silence);
      if (fwrite(src, 1, bytes, stdout) != bytes) return 0; // o app fechou a captura
      capture->ReleaseBuffer(frames);
    }
    if (fflush(stdout) != 0) return 0;
  }
  client->Stop();
  return 0;
}
