import type {
  PageVisualContext,
  VisualFace,
  VisualLabel,
} from '../domain/types'

export interface RawVisualContext {
  labels?: VisualLabel[]
  faces?: VisualFace[]
  analyzedAt?: string
}

const sceneRules: Array<{
  pattern: RegExp
  scene: string
  vocabulary: string[]
}> = [
  {
    pattern: /office|workplace|desk|cubicle|business/i,
    scene: '办公室或职场环境',
    vocabulary: ['职场、公司、汇报、资料、会议等词优先使用自然职场表达'],
  },
  {
    pattern: /chair|table|furniture|indoor|room|interior/i,
    scene: '室内对话或室内会面环境',
    vocabulary: ['室内对白使用自然口语，并根据人物关系调整敬语和称谓'],
  },
  {
    pattern: /school|classroom|student|teacher/i,
    scene: '学校或教室环境',
    vocabulary: ['学校称谓、年级、作业和课堂用语保持校园语境'],
  },
  {
    pattern: /restaurant|cafe|food|table|kitchen/i,
    scene: '餐饮或室内会面环境',
    vocabulary: ['餐饮、邀请和日常寒暄使用生活化口语'],
  },
  {
    pattern: /outdoor|street|park|beach|forest|sky/i,
    scene: '室外场景',
    vocabulary: ['移动、方向和环境描写使用自然户外表达'],
  },
  {
    pattern: /bedroom|bed|sleep|night/i,
    scene: '私密或休息场景',
    vocabulary: ['根据人物关系谨慎选择亲疏程度和语气'],
  },
  {
    pattern: /cartoon|illustration|drawing|comic|manga|sketch/i,
    scene: '黑白漫画或插画',
    vocabulary: ['保持漫画对白节奏，避免书面报告式表达'],
  },
]

function round(value: number): number {
  return Math.round(value * 1000) / 1000
}

function deriveFaceHints(faces: VisualFace[]): string[] {
  if (faces.length === 0) return []
  const hints = [`画面中检测到 ${faces.length} 张人物面部`]
  const smiling = faces.filter(
    (face) => (face.smilingProbability ?? 0) >= 0.65,
  ).length
  if (smiling > 0) hints.push(`${smiling} 张面部呈现微笑表情`)
  const closedEyes = faces.filter(
    (face) =>
      (face.leftEyeOpenProbability ?? 1) < 0.35 &&
      (face.rightEyeOpenProbability ?? 1) < 0.35,
  ).length
  if (closedEyes > 0) hints.push(`${closedEyes} 张面部可能闭眼或低头`)
  if (faces.length >= 2) {
    hints.push('多人同框时注意说话人、代词指向和人物关系')
  }
  return hints
}

export function buildVisualContext(
  raw: RawVisualContext | undefined,
): PageVisualContext {
  const labels = (raw?.labels ?? [])
    .filter(
      (label) =>
        label.text.trim() && Number.isFinite(label.confidence),
    )
    .sort((left, right) => right.confidence - left.confidence)
    .slice(0, 12)
  const labelText = labels.map((label) => label.text).join(' ')
  const scenes: string[] = []
  const vocabularyHints: string[] = []
  for (const rule of sceneRules) {
    if (!rule.pattern.test(labelText)) continue
    scenes.push(rule.scene)
    vocabularyHints.push(...rule.vocabulary)
  }
  const faces = (raw?.faces ?? []).map((face) => ({
    ...face,
    x: round(face.x),
    y: round(face.y),
    width: round(face.width),
    height: round(face.height),
  }))
  return {
    labels,
    faces,
    sceneHints: [...scenes, ...deriveFaceHints(faces)],
    vocabularyHints,
    analyzedAt: new Date().toISOString(),
  }
}
