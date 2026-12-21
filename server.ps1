$ErrorActionPreference = 'Stop'
try {
  $host.UI.RawUI.WindowTitle = 'Морской бой'
  $here = $PSScriptRoot
  $code = [IO.File]::ReadAllText((Join-Path $here 'server.cs'), [Text.Encoding]::UTF8)
  Add-Type -TypeDefinition $code -Language CSharp
  $port = [SeaServer]::Start((Join-Path $here 'game'), 8080)
  if ($port -eq 0) { throw 'Порты 8080-8089 заняты. Закрой другие программы и запусти снова.' }
  Write-Host ''
  Write-Host '  МОРСКОЙ БОЙ запущен. Не закрывай это окно, пока играете.' -ForegroundColor Green
  Write-Host ''
  Write-Host '  Друг в том же Wi-Fi пусть откроет в Chrome:'
  $a = [SeaServer]::Addresses()
  if ($a.Length -eq 0) { Write-Host '  Сеть не найдена. Подключись к Wi-Fi и запусти снова.' -ForegroundColor Yellow }
  foreach ($u in $a) { Write-Host "      $u" -ForegroundColor Cyan }
  Write-Host ''
  Write-Host '  Если Windows спросит про доступ к сети, нажми "Разрешить".'
  Write-Host ''
  Start-Process "http://localhost:$port"
  while ($true) { Start-Sleep -Seconds 60 }
} catch {
  Write-Host ''
  Write-Host ('  Не запустилось: ' + $_.Exception.Message) -ForegroundColor Red
  Read-Host '  Нажми Enter, чтобы закрыть'
}
