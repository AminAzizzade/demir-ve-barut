param(
  [Parameter(Mandatory=$true)][string]$SrcPath,
  [Parameter(Mandatory=$true)][string]$DstPath,
  [int]$Size = 256
)

Add-Type -AssemblyName System.Drawing

$src = [System.Drawing.Bitmap]::FromFile($SrcPath)
$w = $src.Width
$h = $src.Height

# LockBits for blazing fast pixel processing
$rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
$srcData = $src.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$bytes = New-Object byte[] ($w * $h * 4)
[System.Runtime.InteropServices.Marshal]::Copy($srcData.Scan0, $bytes, 0, $bytes.Length)
$src.UnlockBits($srcData)
$src.Dispose()

# Pass 1: Compute chroma-key alpha & despill magenta (#FF00FF)
$minX = $w; $minY = $h; $maxX = 0; $maxY = 0
for ($y = 0; $y -lt $h; $y++) {
  $rowOff = $y * $w * 4
  for ($x = 0; $x -lt $w; $x++) {
    $i = $rowOff + $x * 4
    $b = [int]$bytes[$i]
    $g = [int]$bytes[$i + 1]
    $r = [int]$bytes[$i + 2]

    # Distance from pure magenta: high R and B, low G
    $minRB = if ($r -lt $b) { $r } else { $b }
    $magScore = $minRB - $g

    if ($magScore -gt 95 -and $r -gt 140 -and $b -gt 140) {
      # Pure magenta background -> fully transparent
      $bytes[$i + 3] = 0
      $bytes[$i] = 0; $bytes[$i + 1] = 0; $bytes[$i + 2] = 0
    } elseif ($magScore -gt 38 -and $r -gt 90 -and $b -gt 90) {
      # Soft anti-aliased edge -> smooth alpha + despill purple tint
      $t = ($magScore - 38.0) / (95.0 - 38.0)
      $alpha = [int]([Math]::Max(0, [Math]::Min(255, (1.0 - $t) * 255.0)))
      $bytes[$i + 3] = [byte]$alpha
      # Despill: clamp R and B closer to G so zero purple halo remains
      $cap = [int]([Math]::Min(255, $g + 32))
      if ($r -gt $cap) { $bytes[$i + 2] = [byte]$cap }
      if ($b -gt $cap) { $bytes[$i] = [byte]$cap }
    } else {
      $bytes[$i + 3] = 255
      if ($magScore -gt 20) {
        # Mild edge despill on opaque rim pixels
        $cap = [int]([Math]::Min(255, $g + 40))
        if ($r -gt $cap) { $bytes[$i + 2] = [byte]$cap }
        if ($b -gt $cap) { $bytes[$i] = [byte]$cap }
      }
      if ($x -lt $minX) { $minX = $x }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minY) { $minY = $y }
      if ($y -gt $maxY) { $maxY = $y }
    }
  }
}

$keyed = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$dstData = $keyed.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
[System.Runtime.InteropServices.Marshal]::Copy($bytes, 0, $dstData.Scan0, $bytes.Length)
$keyed.UnlockBits($dstData)

# Crop to tight bounding box + center in square $Size x $Size transparent PNG
if ($maxX -le $minX -or $maxY -le $minY) {
  $minX = 0; $minY = 0; $maxX = $w - 1; $maxY = $h - 1
}
$cw = $maxX - $minX + 1
$ch = $maxY - $minY + 1
$pad = [int]([Math]::Round($Size * 0.05))
$avail = $Size - $pad * 2
$scale = [Math]::Min($avail / [double]$cw, $avail / [double]$ch)
$dw = [int]([Math]::Round($cw * $scale))
$dh = [int]([Math]::Round($ch * $scale))
$dx = [int]([Math]::Floor(($Size - $dw) / 2))
$dy = [int]([Math]::Floor(($Size - $dh) / 2))

$outBmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$gfx = [System.Drawing.Graphics]::FromImage($outBmp)
$gfx.Clear([System.Drawing.Color]::Transparent)
$gfx.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$gfx.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$gfx.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$gfx.DrawImage($keyed, (New-Object System.Drawing.Rectangle($dx, $dy, $dw, $dh)), (New-Object System.Drawing.Rectangle($minX, $minY, $cw, $ch)), [System.Drawing.GraphicsUnit]::Pixel)
$gfx.Dispose()
$keyed.Dispose()

$dir = [System.IO.Path]::GetDirectoryName($DstPath)
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$outBmp.Save($DstPath, [System.Drawing.Imaging.ImageFormat]::Png)
$outBmp.Dispose()
Write-Output "Keyed -> $DstPath ($cw x $ch -> ${Size}x${Size})"
