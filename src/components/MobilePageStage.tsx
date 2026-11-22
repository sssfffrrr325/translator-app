import { forwardRef, useMemo } from 'react'
import type { MangaPage, MangaRegion } from '../domain/types'
import { LocalImage } from './LocalImage'
import {
  fitRegionText,
  LAYOUT_FONT_FAMILY,
  measureTextWidth,
} from '../layout/textLayout'
import { fitMaskedRegion, fitRegionMask } from '../layout/maskLayout'
import {
  collapseDuplicateRegions,
  mergeTinyMangaRegions,
} from '../layout/regionOverlap'
import {
  normalizeOcrBubbleText,
  normalizeTranslatedBubbleText,
} from '../processing/textNormalization'

interface MobilePageStageProps {
  page: MangaPage
  view: 'original' | 'translated'
  interactive?: boolean
  showSourceText?: boolean
  selectedId?: string
  onSelectRegion?: (regionId: string) => void
}

export const MobilePageStage = forwardRef<HTMLDivElement, MobilePageStageProps>(
  function MobilePageStage(
    {
      page,
      view,
      interactive = false,
      showSourceText = false,
      selectedId,
      onSelectRegion,
    },
    ref,
  ) {
    const regions = useMemo(() => {
      const visible = collapseDuplicateRegions(
          page.regions,
          selectedId ? [selectedId] : [],
        )
      return interactive ? visible : mergeTinyMangaRegions(visible)
    }, [interactive, page.regions, selectedId])
    return (
      <div
        ref={ref}
        className="page-stage mobile-page-stage"
        style={{ aspectRatio: `${page.width} / ${page.height}` }}
      >
        <LocalImage blob={page.image} alt={`第 ${page.position} 页`} />
        {view === 'translated' &&
          regions.map((region) =>
            region.translatedText.trim() ? (
              <RegionMask
                key={`mask-${region.id}`}
                page={page}
                region={region}
              />
            ) : null,
          )}
        {regions.map((region) => (
          <RegionOverlay
            key={region.id}
            page={page}
            region={region}
            view={view}
            interactive={interactive}
            showSourceText={showSourceText}
            selected={selectedId === region.id}
            onSelectRegion={onSelectRegion}
          />
        ))}
      </div>
    )
  },
)

function RegionMask({
  page,
  region,
}: {
  page: MangaPage
  region: MangaRegion
}) {
  const mask = fitRegionMask(region, page.width, page.height)
  return (
    <span
      aria-hidden="true"
      className="mobile-page-region-mask"
      style={{
        left: `${mask.x * 100}%`,
        top: `${mask.y * 100}%`,
        width: `${mask.width * 100}%`,
        height: `${mask.height * 100}%`,
        background: region.backgroundColor,
        transform: `rotate(${region.rotation ?? 0}deg)`,
      }}
    />
  )
}

function RegionOverlay({
  page,
  region,
  view,
  interactive,
  showSourceText,
  selected,
  onSelectRegion,
}: {
  page: MangaPage
  region: MangaRegion
  view: 'original' | 'translated'
  interactive: boolean
  showSourceText: boolean
  selected: boolean
  onSelectRegion?: (regionId: string) => void
}) {
  if (view === 'original' && !showSourceText) return null
  const translated = normalizeTranslatedBubbleText(region.translatedText)
  const text =
    view === 'translated'
      ? translated || (region.needsReview ? '待补译' : '待翻译')
      : normalizeOcrBubbleText(region.sourceText)
  if (!text.trim()) return null
  const layoutRegion =
    view === 'translated' && translated
      ? fitMaskedRegion(region, page.width, page.height)
      : region
  const layout = fitRegionText(
    layoutRegion,
    text,
    page.width,
    page.height,
    measureTextWidth,
  )
  const orientation =
    region.orientation ?? (region.height > region.width * 1.35 ? 'vertical' : 'horizontal')
  const className = [
    'mobile-page-region',
    `mobile-page-region--${orientation}`,
    view === 'translated' ? 'mobile-page-region--translated' : '',
    !translated && view === 'translated'
      ? 'mobile-page-region--pending'
      : '',
    region.needsReview ? 'mobile-page-region--review' : '',
    selected ? 'mobile-page-region--selected' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const content = (
    <span
      className="mobile-page-region-text"
      style={{
        color: region.color,
        fontFamily: LAYOUT_FONT_FAMILY,
        fontSize: `${layout.cqwFontSize}cqw`,
        lineHeight: region.lineHeight ?? 1.2,
        textAlign: region.align ?? 'center',
        transform: `rotate(${region.rotation ?? 0}deg)`,
      }}
    >
      {layout.lines.join('\n')}
    </span>
  )
  const style = {
    left: `${layoutRegion.x * 100}%`,
    top: `${layoutRegion.y * 100}%`,
    width: `${layoutRegion.width * 100}%`,
    height: `${layoutRegion.height * 100}%`,
  }
  if (interactive) {
    return (
      <button
        type="button"
        className={className}
        style={style}
        title={region.reviewReason || region.sourceText}
        onClick={(event) => {
          event.stopPropagation()
          onSelectRegion?.(region.id)
        }}
      >
        {content}
      </button>
    )
  }
  return (
    <span className={className} style={style}>
      {content}
    </span>
  )
}
