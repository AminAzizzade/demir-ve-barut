# Node'u işlemci sınırıyla çalıştırır (Docker olmayan Windows için `docker run --cpus` karşılığı).
# Kullanım: powershell -File scripts/islemci-siniri.ps1 0.1 scripts/olcum-sunucusu.mjs
param([double]$Cpus, [string]$Script)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CpuLimit {
  [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr a, string name);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, IntPtr info, uint size);
  static void Set(IntPtr job, int kind, byte[] data) {
    IntPtr p = Marshal.AllocHGlobal(data.Length);
    Marshal.Copy(data, 0, p, data.Length);
    if (!SetInformationJobObject(job, kind, p, (uint)data.Length)) throw new Exception("Is nesnesi ayarlanamadi: " + Marshal.GetLastWin32Error());
    Marshal.FreeHGlobal(p);
  }
  public static void Apply(double cpus) {
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    // JobObjectCpuRateControlInformation: ENABLE | HARD_CAP, oran butun cekirdeklerin on binde biri
    byte[] rate = new byte[8];
    BitConverter.GetBytes((uint)5).CopyTo(rate, 0);
    BitConverter.GetBytes((uint)Math.Max(1, Math.Round(cpus / Environment.ProcessorCount * 10000))).CopyTo(rate, 4);
    Set(job, 15, rate);
    // JobObjectExtendedLimitInformation: KILL_ON_JOB_CLOSE, bu pencere kapaninca node da kapanir
    byte[] limit = new byte[IntPtr.Size == 8 ? 144 : 112];
    BitConverter.GetBytes((uint)0x2000).CopyTo(limit, 16);
    Set(job, 9, limit);
    if (!AssignProcessToJobObject(job, GetCurrentProcess())) throw new Exception("Is nesnesine girilemedi");
  }
}
'@
[CpuLimit]::Apply($Cpus)
& node --max-old-space-size=384 $Script
exit $LASTEXITCODE
