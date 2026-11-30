# encode.ps1 —— 帧序列 + BGM → 成片
#
#   .\encode.ps1 -Frames frames -Audio bed.wav -Out "宣传片.mp4"
#   .\encode.ps1 -Frames frames -Out "无声版.mp4"           # 不传 Audio 就是无声
#
# ffmpeg 路径：优先用 PATH 里的 ffmpeg，找不到就用 -FFmpeg 显式传

param(
  [string]$Frames = "frames",
  [string]$Audio  = "",
  [string]$Out    = "film.mp4",
  [int]$Fps       = 30,
  [int]$Crf       = 20,
  [string]$FFmpeg = "ffmpeg"
)

if (-not (Get-Command $FFmpeg -ErrorAction SilentlyContinue)) {
  $cand = Get-ChildItem "$env:LOCALAPPDATA\..\..\" -Filter ffmpeg.exe -Recurse -ErrorAction SilentlyContinue |
          Select-Object -First 1
  if ($cand) { $FFmpeg = $cand.FullName }
  else { Write-Error "找不到 ffmpeg，请用 -FFmpeg 指定完整路径"; exit 1 }
}

$input = Join-Path $Frames "%05d.jpg"
if (-not (Test-Path (Join-Path $Frames "00000.jpg"))) {
  Write-Error "帧目录里没有 00000.jpg，先跑 render.js"
  exit 1
}

if ($Audio -and (Test-Path $Audio)) {
  & $FFmpeg -y -framerate $Fps -i $input -i $Audio `
    -c:v libx264 -preset medium -crf $Crf -pix_fmt yuv420p `
    -c:a aac -b:a 192k -shortest -movflags +faststart $Out
} else {
  & $FFmpeg -y -framerate $Fps -i $input `
    -c:v libx264 -preset medium -crf $Crf -pix_fmt yuv420p `
    -movflags +faststart $Out
}

if (Test-Path $Out) {
  $mb = [math]::Round((Get-Item $Out).Length / 1MB, 2)
  $dur = & $FFmpeg -hide_banner -i $Out 2>&1 | Select-String "Duration" | ForEach-Object { $_.Line.Trim() }
  Write-Host "输出：$Out  ${mb} MB"
  Write-Host $dur
}
