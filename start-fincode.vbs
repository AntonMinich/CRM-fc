' Fincode CRM: держит сервер приложения запущенным (скрыто, без окна).
' Путь к приложению берётся из расположения этого файла, поэтому скрипт
' не зависит от буквы диска и работает при любом каталоге проекта.
Set fso = CreateObject("Scripting.FileSystemObject")
app = fso.GetParentFolderName(WScript.ScriptFullName)
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = app
node = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Programs\nodejs\node.exe"
If Not fso.FileExists(node) Then node = "node"

' Запускаем сервер и ждём его завершения; при падении поднимаем снова.
Do
  sh.Run """" & node & """ """ & app & "\server\index.mjs""", 0, True
  WScript.Sleep 3000
Loop
