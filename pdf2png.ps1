param([string]$PdfPath, [string]$OutPath, [double]$Scale = 2.0, [double]$CropX = -1, [double]$CropY = -1, [double]$CropW = 0, [double]$CropH = 0, [int]$PageIndex = 0)

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]

Function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}

$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($PdfPath)) ([Windows.Storage.StorageFile])
$pdfDoc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$page = $pdfDoc.GetPage($PageIndex)

$outFolder = [System.IO.Path]::GetDirectoryName($OutPath)
$outName = [System.IO.Path]::GetFileName($OutPath)
$outFile = Await ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync($outFolder)) ([Windows.Storage.StorageFolder])
$outFile = Await ($outFile.CreateFileAsync($outName, [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])

$stream = Await ($outFile.OpenAsync([Windows.Storage.FileAccessMode]::ReadWrite)) ([Windows.Storage.Streams.IRandomAccessStream])
$options = New-Object Windows.Data.Pdf.PdfPageRenderOptions
if ($CropX -ge 0 -and $CropW -gt 0 -and $CropH -gt 0) {
  $options.SourceRect = New-Object Windows.Foundation.Rect([double]$CropX, [double]$CropY, [double]$CropW, [double]$CropH)
  $options.DestinationWidth = [uint32]($CropW * $Scale)
  $options.DestinationHeight = [uint32]($CropH * $Scale)
} else {
  $options.DestinationWidth = [uint32]([double]$page.Dimensions.Width * $Scale)
  $options.DestinationHeight = [uint32]([double]$page.Dimensions.Height * $Scale)
}
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.FullName -eq 'Windows.Foundation.IAsyncAction' })[0]

Function AwaitAction($WinRtAction) {
  $netTask = $asTaskAction.Invoke($null, @($WinRtAction))
  $netTask.Wait(-1) | Out-Null
}

$renderOp = $page.RenderToStreamAsync($stream, $options)
AwaitAction $renderOp
Await ($stream.FlushAsync()) ([bool]) | Out-Null
$stream.Dispose()
$page.Dispose()
Write-Output "Rendered: $OutPath ($($pdfDoc.PageCount) page(s))"
