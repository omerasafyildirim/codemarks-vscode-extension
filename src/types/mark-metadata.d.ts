type MarkMetadata = {
  prefix: string
  prefixStart: number
  prefixEnd: number
  hasLeadingDash: boolean
  hasTrailingDash: boolean
  rawLabel: string
  normalizedLabel: string
  trimmedAfter: string
}

export default MarkMetadata