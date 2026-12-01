' Запуск сервера приложения без окна консоли: процесс не связан с терминалом
' и не закрывается вместе с ним.
' Запуск: wscript tools\start-server.vbs
Option Explicit

Dim shell, fso, root, candidates, nodePath, i, command
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

' Корень проекта — на уровень выше папки tools.
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
shell.CurrentDirectory = root

' node: сначала локальные установки, затем из PATH.
candidates = Array( _
  shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\nodejs\node.exe"), _
  shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\nodejs-portable\node.exe"), _
  shell.ExpandEnvironmentStrings("%ProgramFiles%\nodejs\node.exe"))

nodePath = "node"
For i = 0 To UBound(candidates)
  If fso.FileExists(candidates(i)) Then
    nodePath = candidates(i)
    Exit For
  End If
Next

command = """" & nodePath & """ ""server\index.mjs"""
' 0 — окно скрыто; сервер продолжает работать после закрытия терминала.
shell.Run command, 0, False
