param(
    [Parameter(Mandatory = $true)]
    [int]$CallRoomId,

    [Parameter(Mandatory = $true)]
    [int]$ChildId,

    [string]$PublicBaseUrl = "http://localhost:8080",
    [string]$InternalBaseUrl = "http://localhost:8080",
    [int]$StartUtteranceIndex = 1,
    [string]$TopicKey = "DINOSAURS",

    [Parameter(Mandatory = $true)]
    [string]$ChildText,

    [Parameter(Mandatory = $true)]
    [string]$ParentText,

    [Parameter(Mandatory = $true)]
    [string]$ParentMemo
)

$ErrorActionPreference = "Stop"

function Assert-RequiredSecret {
    param(
        [string]$Name,
        [string]$Value
    )

    # Required secret validation
    if ([string]::IsNullOrWhiteSpace($Value)) {
        throw "$Name environment variable is required"
    }
}

function Invoke-JsonRequest {
    param(
        [string]$Method,
        [string]$Uri,
        [hashtable]$Headers,
        [object]$Body
    )

    # JSON API request
    $parameters = @{
        Method = $Method
        Uri = $Uri
        Headers = $Headers
    }
    if ($null -ne $Body) {
        $parameters.ContentType = "application/json; charset=utf-8"
        $parameters.Body = $Body | ConvertTo-Json -Depth 10 -Compress
    }
    return Invoke-RestMethod @parameters
}

function Get-CodePointCount {
    param([string]$Text)

    # Unicode code point count
    $count = 0
    for ($index = 0; $index -lt $Text.Length; $index++) {
        if ([char]::IsHighSurrogate($Text[$index]) -and $index + 1 -lt $Text.Length -and [char]::IsLowSurrogate($Text[$index + 1])) {
            $index++
        }
        $count++
    }
    return $count
}

$accessToken = $env:DIARY_E2E_ACCESS_TOKEN
$internalApiKey = $env:AI_INTERNAL_API_KEY
Assert-RequiredSecret -Name "DIARY_E2E_ACCESS_TOKEN" -Value $accessToken
Assert-RequiredSecret -Name "AI_INTERNAL_API_KEY" -Value $internalApiKey

$publicBase = $PublicBaseUrl.TrimEnd("/")
$internalBase = $InternalBaseUrl.TrimEnd("/")
$publicHeaders = @{ Authorization = "Bearer $accessToken" }
$internalHeaders = @{ "X-Internal-Api-Key" = $internalApiKey }
$eventSuffix = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()

Write-Host "[1/7] Submit CHILD STT"
$childEvent = Invoke-JsonRequest `
    -Method "POST" `
    -Uri "$internalBase/internal/call-rooms/$CallRoomId/stt-events" `
    -Headers $internalHeaders `
    -Body @{
        schemaVersion = "1.0"
        eventId = "diary-e2e-child-$eventSuffix"
        childId = $ChildId
        utteranceIndex = $StartUtteranceIndex
        speaker = "CHILD"
        isFinal = $true
        text = $ChildText
    }
if (-not $childEvent.success) {
    throw "CHILD STT request failed"
}

Write-Host "[2/7] Submit PARENT STT"
$parentEvent = Invoke-JsonRequest `
    -Method "POST" `
    -Uri "$internalBase/internal/call-rooms/$CallRoomId/stt-events" `
    -Headers $internalHeaders `
    -Body @{
        schemaVersion = "1.0"
        eventId = "diary-e2e-parent-$eventSuffix"
        childId = $ChildId
        utteranceIndex = $StartUtteranceIndex + 1
        speaker = "PARENT"
        isFinal = $true
        text = $ParentText
    }
if (-not $parentEvent.success) {
    throw "PARENT STT request failed"
}

Write-Host "[3/7] Select CONTINUE topic"
$suggestions = Invoke-JsonRequest `
    -Method "GET" `
    -Uri "$publicBase/api/call-rooms/$CallRoomId/conversation-suggestions" `
    -Headers $publicHeaders `
    -Body $null
$topicSuggestions = @($suggestions.data.items | Where-Object {
    $_.suggestionType -eq "TOPIC_CONFIRMATION" -and $_.status -eq "AVAILABLE" -and ([string]::IsNullOrWhiteSpace($TopicKey) -or $_.topicKey -eq $TopicKey)
})
if ($topicSuggestions.Count -eq 0) {
    throw "Available topic confirmation not found for topicKey=$TopicKey"
}
$suggestion = $topicSuggestions[0]
$suggestionId = [Uri]::EscapeDataString($suggestion.suggestionId)

Invoke-JsonRequest `
    -Method "POST" `
    -Uri "$publicBase/api/call-rooms/$CallRoomId/conversation-suggestions/$suggestionId/exposure" `
    -Headers $publicHeaders `
    -Body $null | Out-Null
Invoke-JsonRequest `
    -Method "PATCH" `
    -Uri "$publicBase/api/call-rooms/$CallRoomId/conversation-suggestions/$suggestionId" `
    -Headers $publicHeaders `
    -Body @{ status = "SELECTED" } | Out-Null

Write-Host "[4/7] End call room"
$ended = Invoke-JsonRequest `
    -Method "POST" `
    -Uri "$publicBase/api/call-rooms/$CallRoomId/end" `
    -Headers $publicHeaders `
    -Body $null
if (-not $ended.success -or $ended.data.roomStatus -ne "ENDED") {
    throw "Call room did not transition to ENDED"
}

Write-Host "[5/7] Generate diary"
$stopwatch = [Diagnostics.Stopwatch]::StartNew()
$generation = Invoke-JsonRequest `
    -Method "POST" `
    -Uri "$publicBase/api/call-rooms/$CallRoomId/diary-generation" `
    -Headers $publicHeaders `
    -Body @{ memoContent = $ParentMemo }
$stopwatch.Stop()
if (-not $generation.success -or $null -eq $generation.data.diaryId) {
    throw "Diary generation request failed"
}

Write-Host "[6/7] Query diary"
$diaryId = $generation.data.diaryId
$diary = Invoke-JsonRequest `
    -Method "GET" `
    -Uri "$publicBase/api/diaries/$diaryId" `
    -Headers $publicHeaders `
    -Body $null
if (-not $diary.success) {
    throw "Diary query failed"
}
if ($diary.data.PSObject.Properties.Name -contains "title") {
    throw "Diary response must not contain title"
}
if ($diary.data.diaryStatus -ne "COMPLETED") {
    throw "Diary status is $($diary.data.diaryStatus)"
}
if ([string]::IsNullOrWhiteSpace($diary.data.body)) {
    throw "Diary body is empty"
}

Write-Host "[7/7] Validate body-only and 320 code points"
$bodyCodePoints = Get-CodePointCount -Text $diary.data.body
if ($bodyCodePoints -gt 320) {
    throw "Diary body exceeds 320 code points: $bodyCodePoints"
}

[pscustomobject]@{
    callRoomId = $CallRoomId
    childId = $ChildId
    topicKey = $suggestion.topicKey
    diaryId = $diaryId
    diaryStatus = $diary.data.diaryStatus
    bodyCodePoints = $bodyCodePoints
    generationDurationMs = $stopwatch.ElapsedMilliseconds
    body = $diary.data.body
}
