import type { Analysis, ChartGroup, ChartPair, SheetTable } from '../lib/types.ts'
import { ChartCard } from './ChartCard.tsx'

type ChartDeckProps = {
  table: SheetTable
  groups: ChartGroup[]
  suggested: ChartGroup[]
  all: Analysis[]
  onReplace: (groupId: string, rowIndex: number, side: 'left' | 'right', id: string) => void
  onCustom: (groupId: string, rowIndex: number, side: 'left' | 'right', analysis: Analysis) => void
  onReset: (groupId: string, rowIndex: number, side: 'left' | 'right') => void
  onAddSlide: (analysis: Analysis) => void
  onAppendSlide: (slideId: string, analysis: Analysis) => void
  slides: { id: string; title: string }[]
  slideIds: Set<string>
  visible: boolean
}

export function ChartDeck({
  table,
  groups,
  suggested,
  all,
  onReplace,
  onCustom,
  onReset,
  onAddSlide,
  onAppendSlide,
  slides,
  slideIds,
  visible,
}: ChartDeckProps) {
  const visibleIds = new Set(
    groups.flatMap((group) => group.rows.flatMap((row) => [row.left.id, row.right?.id].filter(Boolean) as string[])),
  )

  return (
    <section className="deck">
      {groups.map((group) => {
        const suggestedGroup = suggested.find((item) => item.id === group.id)
        return (
          <section key={group.id} className="chart-group">
            <h2 className="group-title">{group.title}</h2>
            {group.rows.map((row, rowIndex) => (
              <div key={`${group.id}-${rowIndex}-${row.left.id}`} className="pair">
                {renderCard('left', row, rowIndex, group.id, suggestedGroup, table, all, visibleIds, onReplace, onCustom, onReset, onAddSlide, onAppendSlide, slides, slideIds, visible)}
                {row.right
                  ? renderCard(
                      'right',
                      row,
                      rowIndex,
                      group.id,
                      suggestedGroup,
                      table,
                      all,
                      visibleIds,
                      onReplace,
                      onCustom,
                      onReset,
                      onAddSlide,
                      onAppendSlide,
                      slides,
                      slideIds,
                      visible,
                    )
                  : null}
              </div>
            ))}
          </section>
        )
      })}
    </section>
  )
}

function renderCard(
  side: 'left' | 'right',
  row: ChartPair,
  rowIndex: number,
  groupId: string,
  suggestedGroup: ChartGroup | undefined,
  table: SheetTable,
  all: Analysis[],
  visibleIds: Set<string>,
  onReplace: ChartDeckProps['onReplace'],
  onCustom: ChartDeckProps['onCustom'],
  onReset: ChartDeckProps['onReset'],
  onAddSlide: ChartDeckProps['onAddSlide'],
  onAppendSlide: ChartDeckProps['onAppendSlide'],
  slides: ChartDeckProps['slides'],
  slideIds: Set<string>,
  visible: boolean,
) {
  const analysis = side === 'left' ? row.left : row.right
  if (!analysis) return null
  const suggestedId = suggestedGroup?.rows[rowIndex]?.[side]?.id
  const alternatives = all
    .filter((item) => item.id !== analysis.id)
    .sort((a, b) => Number(visibleIds.has(a.id)) - Number(visibleIds.has(b.id)) || b.score - a.score)
  return (
    <ChartCard
      analysis={analysis}
      table={table}
      alternatives={alternatives}
      replaced={Boolean(suggestedId && analysis.id !== suggestedId)}
      onReplace={(id) => onReplace(groupId, rowIndex, side, id)}
      onCustom={(next) => onCustom(groupId, rowIndex, side, next)}
      onReset={() => onReset(groupId, rowIndex, side)}
      onAddSlide={() => onAddSlide(analysis)}
      onAppendSlide={(slideId) => onAppendSlide(slideId, analysis)}
      slides={slides}
      inSlides={slideIds.has(analysis.id)}
      visible={visible}
    />
  )
}
