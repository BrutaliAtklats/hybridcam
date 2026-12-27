/*
 * Windows 7 SP1 (32-bit i686) Runtime Compatibility Thunks for Rust 1.78+ & Tauri 2
 *
 * Replaces load-time imports of Windows 8+ APIs with runtime-resolved thunks:
 *   - api-ms-win-core-synch-l1-2-0.dll: WaitOnAddress, WakeByAddressSingle, WakeByAddressAll
 *   - api-ms-win-core-winrt-error-l1-1-0.dll: RoOriginateErrorW
 *   - bcryptprimitives.dll: ProcessPrng
 *   - combase.dll: CoCreateFreeThreadedMarshaler, CoTaskMemAlloc, CoTaskMemFree
 *   - kernel32.dll: GetSystemTimePreciseAsFileTime
 *   - ws2_32.dll: GetHostNameW
 *
 * On Windows 8/10/11: delegates to the real OS implementation via GetProcAddress.
 * On Windows 7 SP1:   uses exact Win7-native fallbacks (SRWLOCK+CONDITION_VARIABLE,
 *                     RtlGenRandom/SystemFunction036, GetSystemTimeAsFileTime,
 *                     gethostname, ole32.dll).
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdint.h>
#include <string.h>

/*
 * Force ALL i686 COFF symbol variants (MinGW stdcall + Rust raw-dylib) to bind to our thunk:
 *   - _Name@Bytes        (MinGW stdcall direct symbol, from function's __asm__)
 *   - __imp__Name@Bytes  (MinGW stdcall IAT pointer)
 *   - Name               (Rust raw-dylib direct symbol alias)
 *   - __imp_Name         (Rust raw-dylib IAT pointer)
 */
#define DEFINE_IMP_PTR(name, bytes) \
    const void * w7_imp_##name __asm__("__imp__" #name "@" #bytes) __attribute__((used)) = (const void *)&w7_##name; \
    const void * w7_raw_imp_##name __asm__("__imp_" #name) __attribute__((used)) = (const void *)&w7_##name; \
    __asm__(".globl " #name "\n\t.set " #name ", _" #name "@" #bytes "\n");

/* Helper: atomic pointer cache */
static void *resolve_once(void * volatile *slot, void *(*resolver)(void)) {
    void *fn = InterlockedCompareExchangePointer(slot, NULL, NULL);
    if (fn == NULL) {
        fn = resolver();
        if (fn == NULL) {
            fn = (void *)(uintptr_t)1; /* sentinel: unavailable on this OS */
        }
        InterlockedExchangePointer(slot, fn);
    }
    return (fn == (void *)(uintptr_t)1) ? NULL : fn;
}

/* =========================================================================
 * 1. WaitOnAddress / WakeByAddressSingle / WakeByAddressAll
 * ========================================================================= */

typedef BOOL (WINAPI *PFN_WaitOnAddress)(volatile VOID *, PVOID, SIZE_T, DWORD);
typedef VOID (WINAPI *PFN_WakeByAddressSingle)(PVOID);
typedef VOID (WINAPI *PFN_WakeByAddressAll)(PVOID);

static void * volatile g_pfnWaitOnAddress = NULL;
static void * volatile g_pfnWakeSingle = NULL;
static void * volatile g_pfnWakeAll = NULL;

static void *load_wait_on_address(void) {
    HMODULE h = GetModuleHandleW(L"kernelbase.dll");
    if (!h) h = GetModuleHandleW(L"api-ms-win-core-synch-l1-2-0.dll");
    return h ? (void *)GetProcAddress(h, "WaitOnAddress") : NULL;
}
static void *load_wake_single(void) {
    HMODULE h = GetModuleHandleW(L"kernelbase.dll");
    if (!h) h = GetModuleHandleW(L"api-ms-win-core-synch-l1-2-0.dll");
    return h ? (void *)GetProcAddress(h, "WakeByAddressSingle") : NULL;
}
static void *load_wake_all(void) {
    HMODULE h = GetModuleHandleW(L"kernelbase.dll");
    if (!h) h = GetModuleHandleW(L"api-ms-win-core-synch-l1-2-0.dll");
    return h ? (void *)GetProcAddress(h, "WakeByAddressAll") : NULL;
}

#define FUTEX_BUCKETS 64

typedef struct {
    SRWLOCK lock;
    CONDITION_VARIABLE cv;
} FutexBucket;

static FutexBucket g_futexBuckets[FUTEX_BUCKETS]; /* zero-init == SRWLOCK_INIT / CONDITION_VARIABLE_INIT */

static FutexBucket *futex_bucket_for(const volatile void *addr) {
    uintptr_t p = (uintptr_t)addr;
    /* Mix address bits */
    p ^= (p >> 12);
    p ^= (p >> 5);
    return &g_futexBuckets[p & (FUTEX_BUCKETS - 1)];
}

static int mem_eq_atomic(volatile const void *addr, const void *cmp, SIZE_T size) {
    switch (size) {
        case 1: {
            uint8_t a = *(volatile const uint8_t *)addr;
            uint8_t b = *(const uint8_t *)cmp;
            return a == b;
        }
        case 2: {
            uint16_t a = *(volatile const uint16_t *)addr;
            uint16_t b = *(const uint16_t *)cmp;
            return a == b;
        }
        case 4: {
            uint32_t a = *(volatile const uint32_t *)addr;
            uint32_t b = *(const uint32_t *)cmp;
            return a == b;
        }
        case 8: {
            LONG64 a = InterlockedCompareExchange64((volatile LONG64 *)addr, 0, 0);
            LONG64 b;
            memcpy(&b, cmp, 8);
            return a == b;
        }
        default:
            return -1;
    }
}

BOOL WINAPI w7_WaitOnAddress(volatile VOID *Address, PVOID CompareAddress, SIZE_T AddressSize, DWORD dwMilliseconds)
    __asm__("_WaitOnAddress@16");
BOOL WINAPI w7_WaitOnAddress(volatile VOID *Address, PVOID CompareAddress, SIZE_T AddressSize, DWORD dwMilliseconds) {
    PFN_WaitOnAddress native = (PFN_WaitOnAddress)resolve_once(&g_pfnWaitOnAddress, load_wait_on_address);
    if (native) {
        return native(Address, CompareAddress, AddressSize, dwMilliseconds);
    }

    if (Address == NULL || CompareAddress == NULL ||
        (AddressSize != 1 && AddressSize != 2 && AddressSize != 4 && AddressSize != 8)) {
        SetLastError(ERROR_INVALID_PARAMETER);
        return FALSE;
    }

    FutexBucket *b = futex_bucket_for(Address);
    AcquireSRWLockExclusive(&b->lock);
    if (!mem_eq_atomic(Address, CompareAddress, AddressSize)) {
        ReleaseSRWLockExclusive(&b->lock);
        return TRUE;
    }
    if (dwMilliseconds == 0) {
        ReleaseSRWLockExclusive(&b->lock);
        SetLastError(ERROR_TIMEOUT);
        return FALSE;
    }
    BOOL ok = SleepConditionVariableSRW(&b->cv, &b->lock, dwMilliseconds, 0);
    DWORD err = ok ? 0 : GetLastError();
    ReleaseSRWLockExclusive(&b->lock);
    if (!ok) {
        SetLastError(err);
        return FALSE;
    }
    return TRUE;
}
DEFINE_IMP_PTR(WaitOnAddress, 16)

VOID WINAPI w7_WakeByAddressSingle(PVOID Address) __asm__("_WakeByAddressSingle@4");
VOID WINAPI w7_WakeByAddressSingle(PVOID Address) {
    PFN_WakeByAddressSingle native = (PFN_WakeByAddressSingle)resolve_once(&g_pfnWakeSingle, load_wake_single);
    if (native) {
        native(Address);
        return;
    }
    if (!Address) return;
    FutexBucket *b = futex_bucket_for(Address);
    AcquireSRWLockExclusive(&b->lock);
    /* Wake all waiters in the hash bucket to avoid lost wakeups on hash collisions. */
    WakeAllConditionVariable(&b->cv);
    ReleaseSRWLockExclusive(&b->lock);
}
DEFINE_IMP_PTR(WakeByAddressSingle, 4)

VOID WINAPI w7_WakeByAddressAll(PVOID Address) __asm__("_WakeByAddressAll@4");
VOID WINAPI w7_WakeByAddressAll(PVOID Address) {
    PFN_WakeByAddressAll native = (PFN_WakeByAddressAll)resolve_once(&g_pfnWakeAll, load_wake_all);
    if (native) {
        native(Address);
        return;
    }
    if (!Address) return;
    FutexBucket *b = futex_bucket_for(Address);
    AcquireSRWLockExclusive(&b->lock);
    WakeAllConditionVariable(&b->cv);
    ReleaseSRWLockExclusive(&b->lock);
}
DEFINE_IMP_PTR(WakeByAddressAll, 4)

/* =========================================================================
 * 2. ProcessPrng (bcryptprimitives.dll -> fallback advapi32!SystemFunction036)
 * ========================================================================= */

typedef BOOL (WINAPI *PFN_ProcessPrng)(PBYTE, SIZE_T);
typedef BOOLEAN (WINAPI *PFN_RtlGenRandom)(PVOID, ULONG);

static void * volatile g_pfnProcessPrng = NULL;
static void * volatile g_pfnRtlGenRandom = NULL;

static void *load_process_prng(void) {
    HMODULE h = LoadLibraryW(L"bcryptprimitives.dll");
    return h ? (void *)GetProcAddress(h, "ProcessPrng") : NULL;
}
static void *load_rtl_gen_random(void) {
    HMODULE h = LoadLibraryW(L"advapi32.dll");
    return h ? (void *)GetProcAddress(h, "SystemFunction036") : NULL;
}

BOOL WINAPI w7_ProcessPrng(PBYTE pbData, SIZE_T cbData) __asm__("_ProcessPrng@8");
BOOL WINAPI w7_ProcessPrng(PBYTE pbData, SIZE_T cbData) {
    PFN_ProcessPrng native = (PFN_ProcessPrng)resolve_once(&g_pfnProcessPrng, load_process_prng);
    if (native) {
        return native(pbData, cbData);
    }
    PFN_RtlGenRandom rtl = (PFN_RtlGenRandom)resolve_once(&g_pfnRtlGenRandom, load_rtl_gen_random);
    if (rtl) {
        return rtl(pbData, (ULONG)cbData) ? TRUE : FALSE;
    }
    return FALSE;
}
DEFINE_IMP_PTR(ProcessPrng, 8)

/* =========================================================================
 * 3. GetSystemTimePreciseAsFileTime (kernel32.dll -> fallback GetSystemTimeAsFileTime)
 * ========================================================================= */

typedef VOID (WINAPI *PFN_GetSystemTimePreciseAsFileTime)(LPFILETIME);
static void * volatile g_pfnPreciseTime = NULL;

static void *load_precise_time(void) {
    HMODULE h = GetModuleHandleW(L"kernel32.dll");
    return h ? (void *)GetProcAddress(h, "GetSystemTimePreciseAsFileTime") : NULL;
}

VOID WINAPI w7_GetSystemTimePreciseAsFileTime(LPFILETIME lpSystemTimeAsFileTime)
    __asm__("_GetSystemTimePreciseAsFileTime@4");
VOID WINAPI w7_GetSystemTimePreciseAsFileTime(LPFILETIME lpSystemTimeAsFileTime) {
    PFN_GetSystemTimePreciseAsFileTime native =
        (PFN_GetSystemTimePreciseAsFileTime)resolve_once(&g_pfnPreciseTime, load_precise_time);
    if (native) {
        native(lpSystemTimeAsFileTime);
        return;
    }
    GetSystemTimeAsFileTime(lpSystemTimeAsFileTime);
}
DEFINE_IMP_PTR(GetSystemTimePreciseAsFileTime, 4)

/* =========================================================================
 * 4. GetHostNameW (ws2_32.dll -> fallback ws2_32!gethostname + MultiByteToWideChar)
 * ========================================================================= */

typedef int (WINAPI *PFN_GetHostNameW)(PWSTR, int);
typedef int (WINAPI *PFN_gethostname)(char *, int);
static void * volatile g_pfnGetHostNameW = NULL;
static void * volatile g_pfnGetHostNameA = NULL;

static void *load_gethostname_w(void) {
    HMODULE h = LoadLibraryW(L"ws2_32.dll");
    return h ? (void *)GetProcAddress(h, "GetHostNameW") : NULL;
}
static void *load_gethostname_a(void) {
    HMODULE h = LoadLibraryW(L"ws2_32.dll");
    return h ? (void *)GetProcAddress(h, "gethostname") : NULL;
}

int WINAPI w7_GetHostNameW(PWSTR name, int namelen) __asm__("_GetHostNameW@8");
int WINAPI w7_GetHostNameW(PWSTR name, int namelen) {
    PFN_GetHostNameW native = (PFN_GetHostNameW)resolve_once(&g_pfnGetHostNameW, load_gethostname_w);
    if (native) {
        return native(name, namelen);
    }
    PFN_gethostname gha = (PFN_gethostname)resolve_once(&g_pfnGetHostNameA, load_gethostname_a);
    if (!gha || !name || namelen <= 0) {
        return -1;
    }
    char buf[260];
    if (gha(buf, (int)sizeof(buf)) != 0) {
        return -1;
    }
    buf[sizeof(buf) - 1] = '\0';
    int n = MultiByteToWideChar(CP_ACP, 0, buf, -1, name, namelen);
    return (n > 0) ? 0 : -1;
}
DEFINE_IMP_PTR(GetHostNameW, 8)

/* =========================================================================
 * 5. combase.dll forwards -> ole32.dll (native on Windows 7 through 11!)
 *    CoCreateFreeThreadedMarshaler, CoTaskMemAlloc, CoTaskMemFree
 * ========================================================================= */

typedef HRESULT (WINAPI *PFN_CoCreateFreeThreadedMarshaler)(void *, void **);
typedef LPVOID  (WINAPI *PFN_CoTaskMemAlloc)(SIZE_T);
typedef VOID    (WINAPI *PFN_CoTaskMemFree)(LPVOID);

static void * volatile g_pfnCoCreateFTM = NULL;
static void * volatile g_pfnCoTaskMemAlloc = NULL;
static void * volatile g_pfnCoTaskMemFree = NULL;

static void *load_co_ftm(void) {
    HMODULE h = LoadLibraryW(L"ole32.dll");
    return h ? (void *)GetProcAddress(h, "CoCreateFreeThreadedMarshaler") : NULL;
}
static void *load_co_alloc(void) {
    HMODULE h = LoadLibraryW(L"ole32.dll");
    return h ? (void *)GetProcAddress(h, "CoTaskMemAlloc") : NULL;
}
static void *load_co_free(void) {
    HMODULE h = LoadLibraryW(L"ole32.dll");
    return h ? (void *)GetProcAddress(h, "CoTaskMemFree") : NULL;
}

HRESULT WINAPI w7_CoCreateFreeThreadedMarshaler(void *punkOuter, void **ppunkMarshal)
    __asm__("_CoCreateFreeThreadedMarshaler@8");
HRESULT WINAPI w7_CoCreateFreeThreadedMarshaler(void *punkOuter, void **ppunkMarshal) {
    PFN_CoCreateFreeThreadedMarshaler fn =
        (PFN_CoCreateFreeThreadedMarshaler)resolve_once(&g_pfnCoCreateFTM, load_co_ftm);
    return fn ? fn(punkOuter, ppunkMarshal) : E_NOTIMPL;
}
DEFINE_IMP_PTR(CoCreateFreeThreadedMarshaler, 8)

LPVOID WINAPI w7_CoTaskMemAlloc(SIZE_T cb) __asm__("_CoTaskMemAlloc@4");
LPVOID WINAPI w7_CoTaskMemAlloc(SIZE_T cb) {
    PFN_CoTaskMemAlloc fn = (PFN_CoTaskMemAlloc)resolve_once(&g_pfnCoTaskMemAlloc, load_co_alloc);
    return fn ? fn(cb) : NULL;
}
DEFINE_IMP_PTR(CoTaskMemAlloc, 4)

VOID WINAPI w7_CoTaskMemFree(LPVOID pv) __asm__("_CoTaskMemFree@4");
VOID WINAPI w7_CoTaskMemFree(LPVOID pv) {
    PFN_CoTaskMemFree fn = (PFN_CoTaskMemFree)resolve_once(&g_pfnCoTaskMemFree, load_co_free);
    if (fn) fn(pv);
}
DEFINE_IMP_PTR(CoTaskMemFree, 4)

/* =========================================================================
 * 6. RoOriginateErrorW (api-ms-win-core-winrt-error-l1-1-0.dll -> no-op on Win7)
 * ========================================================================= */

typedef BOOL (WINAPI *PFN_RoOriginateErrorW)(HRESULT, UINT, PCWSTR);
static void * volatile g_pfnRoOriginateErrorW = NULL;

static void *load_ro_originate(void) {
    HMODULE h = GetModuleHandleW(L"combase.dll");
    if (!h) h = GetModuleHandleW(L"api-ms-win-core-winrt-error-l1-1-0.dll");
    return h ? (void *)GetProcAddress(h, "RoOriginateErrorW") : NULL;
}

BOOL WINAPI w7_RoOriginateErrorW(HRESULT error, UINT cchMax, PCWSTR message)
    __asm__("_RoOriginateErrorW@12");
BOOL WINAPI w7_RoOriginateErrorW(HRESULT error, UINT cchMax, PCWSTR message) {
    PFN_RoOriginateErrorW native =
        (PFN_RoOriginateErrorW)resolve_once(&g_pfnRoOriginateErrorW, load_ro_originate);
    if (native) {
        return native(error, cchMax, message);
    }
    return FALSE;
}
DEFINE_IMP_PTR(RoOriginateErrorW, 12)
