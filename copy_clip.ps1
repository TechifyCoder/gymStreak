Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$filePath = "c:\Users\satish patel\OneDrive\Desktop\vscode\web devlop-ement\gymStreak\wolf_artwork.jpg"
$image = [System.Drawing.Image]::FromFile($filePath)
[System.Windows.Forms.Clipboard]::SetImage($image)
Write-Output "Successfully set image to clipboard"
