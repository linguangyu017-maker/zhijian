param(
  [Parameter(Mandatory = $true)][int]$Size,
  [Parameter(Mandatory = $true)][string]$OutPath
)

Add-Type -AssemblyName System.Drawing

function RoundRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = [Math]::Max(1, $r * 2)
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function FillPoly($graphics, $brush, [object[]]$points) {
  $graphics.FillPolygon($brush, [System.Drawing.PointF[]]$points)
}

$bmp = New-Object System.Drawing.Bitmap $Size, $Size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.Clear([System.Drawing.Color]::Transparent)
$g.ScaleTransform(($Size / 256.0), ($Size / 256.0))

$tile = RoundRect 6 6 244 244 56
$bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush (
  (New-Object System.Drawing.Point 20, 8),
  (New-Object System.Drawing.Point 236, 248),
  [System.Drawing.Color]::FromArgb(255, 28, 74, 102),
  [System.Drawing.Color]::FromArgb(255, 8, 28, 42)
)
$g.FillPath($bg, $tile)

$glow = New-Object System.Drawing.Drawing2D.GraphicsPath
$glow.AddEllipse(48, 36, 160, 150)
$glowBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush $glow
$glowBrush.CenterColor = [System.Drawing.Color]::FromArgb(70, 70, 150, 190)
$glowBrush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 8, 28, 42))
$g.SetClip($tile)
$g.FillPath($glowBrush, $glow)
$g.ResetClip()

$light = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 86, 196, 232))
$mid = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 36, 146, 196))
$deep = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 18, 92, 138))
$edge = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 168, 226, 245))

# Folded paper ribbon: a bright front face, a folded side, and a darker underside.
FillPoly $g $deep @(
  (New-Object System.Drawing.PointF 78, 168),
  (New-Object System.Drawing.PointF 128, 206),
  (New-Object System.Drawing.PointF 188, 118),
  (New-Object System.Drawing.PointF 150, 92)
)
FillPoly $g $mid @(
  (New-Object System.Drawing.PointF 150, 92),
  (New-Object System.Drawing.PointF 188, 118),
  (New-Object System.Drawing.PointF 188, 62),
  (New-Object System.Drawing.PointF 150, 48)
)
FillPoly $g $light @(
  (New-Object System.Drawing.PointF 62, 118),
  (New-Object System.Drawing.PointF 128, 168),
  (New-Object System.Drawing.PointF 188, 78),
  (New-Object System.Drawing.PointF 150, 48),
  (New-Object System.Drawing.PointF 118, 96),
  (New-Object System.Drawing.PointF 92, 78)
)
FillPoly $g $edge @(
  (New-Object System.Drawing.PointF 150, 48),
  (New-Object System.Drawing.PointF 162, 56),
  (New-Object System.Drawing.PointF 128, 108),
  (New-Object System.Drawing.PointF 118, 96)
)
FillPoly $g $deep @(
  (New-Object System.Drawing.PointF 62, 118),
  (New-Object System.Drawing.PointF 92, 78),
  (New-Object System.Drawing.PointF 108, 90),
  (New-Object System.Drawing.PointF 78, 130)
)

$dir = Split-Path -Parent $OutPath
if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
$bmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()
$bg.Dispose()
$glowBrush.Dispose()
