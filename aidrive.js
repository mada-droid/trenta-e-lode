// aidrive.js: asks ChatGPT, Claude or Gemini in the student's OWN desktop app or browser (where they are already signed
// in), with nothing to do by hand. Windows only. A small PowerShell helper uses Windows UI Automation, the accessibility
// interface screen readers use: it finds the chat window and its message box, pastes the files and the request (as
// Ctrl V would), presses Send, waits until the answer has finished and presses the answer's Copy button. The page's
// clipboard watcher then imports the answer. Nothing runs inside the AI's page and no sign-in is touched.
// Steps reported to the page: open, login, focus, attach, write, upload, sent, copy, copied, nocopy, closed, error.
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const PS = String.raw`param([string]$Ai, [string]$Dir)
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class FmW {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  public static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static List<IntPtr> All() { var l = new List<IntPtr>(); EnumWindows((h, x) => { if (IsWindowVisible(h)) l.Add(h); return true; }, IntPtr.Zero); return l; }
  public static bool Front(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    if (GetForegroundWindow() == h) return true;
    keybd_event(0, 0, 0, UIntPtr.Zero); // a no-op key press lets this process bring a window to the front
    SetForegroundWindow(h);
    return GetForegroundWindow() == h;
  }
}
"@
$AE = [System.Windows.Automation.AutomationElement]
$CT = [System.Windows.Automation.ControlType]
$TS = [System.Windows.Automation.TreeScope]::Descendants
function Say($step, $detail) { [Console]::Out.WriteLine((@{ step = $step; detail = [string]$detail; hwnd = [int64]$script:h } | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
$titleRx = @{ chatgpt = 'ChatGPT'; claude = '(^|[-|·—–] ?)Claude( ?[-|·—–]|$)'; gemini = 'Gemini' }[$Ai]
$sendRx = '^(send|invia|envoyer|enviar|senden|absenden|verzenden|wyślij|gönder|отправить|إرسال|발송|送信|发送)\b'
$stopRx = '^(stop|interrompi|arresta|ferma|arrêter|detener|parar|anhalten|stoppen|zatrzymaj|durdur|остановить|إيقاف|停止)'
$copyRx = '^(copy|copia|copier|copiar|kopieren|kopiëren|kopiuj|kopyala|копировать|نسخ|コピー|复制)'
$boxRx = 'prompt|message|messaggio|mensaje|nachricht|chiedi|ask|scrivi|write|chat|reply|rispondi|domanda|enter|inserisci|type'
$prompt = [IO.File]::ReadAllText((Join-Path $Dir 'prompt.txt'), [Text.Encoding]::UTF8)
$files = @([IO.File]::ReadAllLines((Join-Path $Dir 'files.txt'), [Text.Encoding]::UTF8) | Where-Object { $_ -and (Test-Path -LiteralPath $_) })
$script:h = [IntPtr]::Zero

function FindWin {
  $f = [FmW]::GetForegroundWindow()
  $cands = @($f) + @([FmW]::All())
  foreach ($w in $cands) {
    if ($w -eq [IntPtr]::Zero) { continue }
    $t = [FmW]::Title($w); $c = [FmW]::Cls($w)
    if ($t -match $titleRx -and $t -notmatch 'Full Mark|Visual Studio Code|PowerShell|Explorer' -and $c -ne 'CabinetWClass' -and $c -ne 'ConsoleWindowClass') { return $w }
  }
  return [IntPtr]::Zero
}
function Root { try { return $AE::FromHandle($script:h) } catch { return $null } }
function Buttons($root, $rx) {
  if (-not $root) { return @() }
  $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Button)
  $out = @()
  try { foreach ($b in $root.FindAll($TS, $cond)) { $n = [string]$b.Current.Name; if ($n.Length -le 40 -and $n -match $rx -and -not $b.Current.IsOffscreen) { $out += $b } } } catch { }
  return $out
}
function Composer($root) {
  if (-not $root) { return $null }
  try {
    $e = $root.FindFirst($TS, (New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, 'prompt-textarea')))
    if ($e) { return $e }
    $best = $null
    $types = New-Object System.Windows.Automation.OrCondition((New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Edit)), (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Group)))
    foreach ($x in $root.FindAll($TS, $types)) {
      $c = $x.Current
      if ($c.IsOffscreen -or -not $c.IsEnabled) { continue }
      $rich = $c.ClassName -match 'ProseMirror|ql-editor' # the chat boxes of claude.ai, chatgpt.com and gemini.google.com
      if (-not $rich -and ($c.ControlType -ne $CT::Edit -or -not $c.IsKeyboardFocusable)) { continue }
      if ($c.Name -match 'search|cerca|address|indirizzo|url|e-?mail|password|codice|code') { continue }
      if ($rich -or $c.Name -match $boxRx -or $c.ClassName -match 'textarea') { $best = $x }
    }
    return $best
  } catch { return $null }
}
function Alive {
  if (-not [FmW]::IsWindow($script:h)) { $script:h = FindWin }
  if ($script:h -eq [IntPtr]::Zero) { return $false }
  # Another tab in front (the title no longer names the AI): ask to go back to it, and wait.
  $said = $false
  while ([FmW]::IsWindow($script:h) -and [FmW]::Title($script:h) -notmatch $titleRx) {
    $o = FindWin; if ($o -ne [IntPtr]::Zero) { $script:h = $o; break }
    if (-not $said) { Say 'tab'; $said = $true }
    Start-Sleep -Milliseconds 1000
  }
  if ($said) { Say $script:stage }
  return [FmW]::IsWindow($script:h)
}
$script:stage = 'open'
function Clip($set) { for ($i = 0; $i -lt 10; $i++) { try { & $set; return $true } catch { Start-Sleep -Milliseconds 150 } }; return $false }
# Bring the chat window to the front with the cursor in its message box. If Windows refuses (the student is typing
# elsewhere), ask them to click the window once and wait.
function FocusBox {
  $said = $false
  for ($i = 0; $i -lt 240; $i++) {
    if (-not (Alive)) { Say 'closed'; exit }
    [void][FmW]::Front($script:h)
    $box = Composer (Root)
    if ($box) { try { $box.SetFocus() } catch { } }
    Start-Sleep -Milliseconds 300
    if ([FmW]::GetForegroundWindow() -eq $script:h) { if ($said) { Say $script:stage }; return $box }
    if (-not $said) { Say 'focus'; $said = $true }
    Start-Sleep -Milliseconds 700
  }
  Say 'error' 'The chat window could not be brought to the front.'; exit
}

# 1. The window (the app or the browser that was just opened)
Say 'open'
$t0 = Get-Date
while (($script:h = FindWin) -eq [IntPtr]::Zero) { if (((Get-Date) - $t0).TotalSeconds -gt 90) { Say 'error' 'The window did not open.'; exit }; Start-Sleep -Milliseconds 700 }
Say 'open'
# 2. The message box: missing while the page loads, or on the sign-in page
$t0 = Get-Date; $login = $false
while ($true) {
  if (-not (Alive)) { Say 'closed'; exit }
  $box = Composer (Root)
  if ($box) { break }
  $s = ((Get-Date) - $t0).TotalSeconds
  if ($s -gt 25 -and -not $login) { Say 'login'; $login = $true }
  if ($s -gt 1200) { Say 'error' 'The chat box did not appear (signed in?).'; exit }
  Start-Sleep -Milliseconds 1500
}
Start-Sleep -Milliseconds 1500
$copies0 = @(Buttons (Root) $copyRx).Count
# 3. The files, then the request, pasted into the message box
Say 'attach'; $script:stage = 'attach'
if ($files.Count) {
  $col = New-Object System.Collections.Specialized.StringCollection; foreach ($f in $files) { [void]$col.Add($f) }
  [void](Clip { [System.Windows.Forms.Clipboard]::SetFileDropList($col) })
  [void](FocusBox); [System.Windows.Forms.SendKeys]::SendWait('^v')
  Start-Sleep -Milliseconds (1500 + 700 * $files.Count)
}
Say 'write'; $script:stage = 'write'
[void](Clip { [System.Windows.Forms.Clipboard]::SetText($prompt) })
[void](FocusBox); [System.Windows.Forms.SendKeys]::SendWait('^v')
Start-Sleep -Milliseconds 1500
# 4. Send once the uploads have finished (the Send button is disabled meanwhile)
Say 'upload'; $script:stage = 'upload'
$t0 = Get-Date; $ok = 0; $sent = $false
while (-not $sent) {
  if (-not (Alive)) { Say 'closed'; exit }
  $b = @(Buttons (Root) $sendRx | Where-Object { $_.Current.IsEnabled }) | Select-Object -Last 1
  if ($b) { $ok++ } else { $ok = 0 }
  if ($ok -ge 2) {
    try { $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() } catch { [void](FocusBox); [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
    $sent = $true
  } elseif (((Get-Date) - $t0).TotalSeconds -gt 600) { Say 'error' 'The files did not finish uploading.'; exit }
  elseif (((Get-Date) - $t0).TotalSeconds -gt 40 -and -not @(Buttons (Root) $sendRx).Count) { [void](FocusBox); [System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); $sent = $true }
  else { Start-Sleep -Milliseconds 1000 }
}
Start-Sleep -Milliseconds 2500
if (@(Buttons (Root) $sendRx | Where-Object { $_.Current.IsEnabled }).Count -and -not @(Buttons (Root) $stopRx).Count) { [void](FocusBox); [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
Say 'sent'; $script:stage = 'sent'
# 5. Wait for the whole answer: the Stop button shows while the AI writes. Without one, the answer is done when its
#    Copy buttons have appeared and nothing has changed for a while.
$t0 = Get-Date; $seen = $false; $quiet = 0; $last = -1; $stable = 0
while ($true) {
  Start-Sleep -Milliseconds 2000
  if (-not (Alive)) { Say 'closed'; exit }
  $root = Root
  if (@(Buttons $root $stopRx).Count) { $seen = $true; $quiet = 0; continue }
  $n = @(Buttons $root $copyRx).Count
  if ($seen) { $quiet++; if (($quiet -ge 3 -and $n -gt $copies0) -or $quiet -ge 8) { break } }
  if ($n -gt $copies0) { if ($n -eq $last) { $stable++ } else { $stable = 0 }; if ($stable -ge 8) { break } }
  $last = $n
  if (((Get-Date) - $t0).TotalSeconds -gt 1800) { Say 'nocopy'; exit }
}
# 6. Copy the answer: the JSON block's own Copy button first, then the answer's.
Say 'copy'; $script:stage = 'copy'
Start-Sleep -Milliseconds 1200
[void][FmW]::Front($script:h) # the page can only write to the clipboard while its window is in front
Start-Sleep -Milliseconds 400
$all = @(Buttons (Root) $copyRx)
$cands = @($all | Where-Object { $_.Current.Name -match 'code|codice|código|code' }) ; [array]::Reverse($cands)
$rest = @($all | Where-Object { $_.Current.Name -notmatch 'code|codice|código|code' }); [array]::Reverse($rest)
foreach ($b in @($cands + $rest | Select-Object -First 6)) {
  try { $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() } catch { continue }
  Start-Sleep -Milliseconds 700
  $t = ''; [void](Clip { $script:t = [System.Windows.Forms.Clipboard]::GetText() }); $t = $script:t
  if ($t -match '"(topics|plan|cards|videos)"\s*:') { Say 'copied'; exit }
}
Say 'nocopy'
`;

function psFile() {
  const f = path.join(app.getPath('userData'), 'aidrive.ps1');
  try { if (fs.readFileSync(f, 'utf8') === '﻿' + PS) return f; } catch { /* write it */ }
  fs.writeFileSync(f, '﻿' + PS, 'utf8'); // the BOM makes Windows PowerShell read it as UTF-8
  return f;
}

// Starts the helper. The app or the browser must have been opened just before. onStep(step, detail).
function run({ ai, prompt, files, onStep }) {
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'fullmark-ai-'));
  fs.writeFileSync(path.join(dir, 'prompt.txt'), prompt, 'utf8');
  fs.writeFileSync(path.join(dir, 'files.txt'), (files || []).join('\r\n'), 'utf8');
  const o = { hwnd: 0, ended: false, last: '' };
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', psFile(), '-Ai', ai, '-Dir', dir], { windowsHide: true });
  let buf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!l.startsWith('{')) continue;
      try { const m = JSON.parse(l); if (m.hwnd) o.hwnd = m.hwnd; o.last = m.step; onStep(m.step, m.detail || ''); } catch { /* not ours */ }
    }
  });
  let err = '';
  p.stderr.setEncoding('utf8'); p.stderr.on('data', d => { err = (err + d).slice(-2000); });
  p.on('exit', () => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* temp */ }
    if (!o.ended && !['copied', 'nocopy', 'closed', 'error'].includes(o.last)) onStep('error', err.trim().split('\n').pop() || 'The helper stopped.');
    o.ended = true;
  });
  o.stop = () => { o.ended = true; try { p.kill(); } catch { /* gone */ } };
  // "Show the window": bring the chat window to the front.
  o.show = () => new Promise(res => {
    if (!o.hwnd) return res(false);
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Add-Type -Name F -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c); [DllImport("user32.dll")] public static extern bool IsWindow(System.IntPtr h);'; $h = [IntPtr]${Number(o.hwnd)}; if ([W.F]::IsWindow($h)) { [void][W.F]::ShowWindow($h, 9); [void][W.F]::SetForegroundWindow($h); 'ok' }`], { windowsHide: true, timeout: 8000 }, (e, out) => res(!e && /ok/.test(String(out))));
  });
  return o;
}

module.exports = { run, supported: process.platform === 'win32' };
