import { conversationRequest, isPass, submissionHold } from './dialogue';

export type VoiceMode = 'manual' | 'command' | 'pause';

const endPhrase =
  /(?:^|[\s,.!?，。！？]|(?<=[\u4e00-\u9fff]))(?:that['’]?s my answer|that is my answer|i['’]?m done answering|(?:please )?submit (?:my )?answer|回答完毕|请?提交回答|我答完了)[.!?。！？\s]*$/i;

const questionEnd =
  /(?:^|[\s,.!?，。！？]|(?<=[\u4e00-\u9fff]))(?:that['’]?s my question|that is my question|(?:please )?ask (?:my )?question|提问完毕|我的问题说完了)[.!?。！？\s]*$/i;

export function doneAsking(text: string) {
  const value = text
    .trim()
    .replace(/^(?:thank you|thanks|谢谢)[.,!，。！\s]+/i, '')
    .replace(/^(?:i (?:think|guess)|no[.,! ]+(?=that))(?:\s+)?(?=that['’]s (?:all|it)\b)/i, '')
    .replace(/^no (more|further|other) questions from me\b/i, 'No $1 questions')
    .replace(
      /[.,!，。！\s]+(?:thanks|thank you)(?: (?:so much|very much))?(?: for (?:your|the) time)?[.!?\s]*$|[，。！\s]*(?:谢谢|感谢)(?:您|你)?(?:的时间)?[。！？\s]*$/i,
      '',
    )
    .replace(/[.!?。！？\s]*$/, '');
  return /^(?:no(?: (?:more |further |other )?questions|[,. ]+i(?:['’]m| am) (?:all )?(?:good|set))?|(?:i )?(?:(?:don['’]?t|do not) have (?:any )?|have no )(?:more |further |other )?questions(?: (?:for now|at this time))?|that(?:['’]?s| is) (?:all|it|everything)(?: (?:for|from) me)?|see review|(?:我)?(?:没|没有)(?:其他|别的|更多)?问题了?|没有了|结束面试|查看复盘)$/i.test(
    value,
  );
}

// Clarifying a role or asking a team question is real content here. Only
// playback, microphone and turn-taking controls stay outside the quota.
export function closingControl(value: string) {
  if (
    /^(?:(?:could|may|can) i ask (?:you )?(?:a|another|one(?: more)?) question|(?:我)?(?:可以|能)(?:再)?问(?:一)?个问题吗)[?？.。!！]*$/i.test(
      value.trim(),
    )
  )
    return { kind: 'ready' as const, text: value, draft: '' };
  const request = conversationRequest(value);
  if (request && ['think', 'repeat', 'slower', 'audio', 'ready', 'stop'].includes(request.kind)) return request;
}

// Never interpret a quoted, negative or instructional suffix as consent.
// A blocked suffix also vetoes the six-second timer.
function endCommand(value: string, closing: boolean) {
  if (submissionHold(value)) return null;
  if (
    /["“‘](?:that['’]?s my (?:answer|question)|submit my answer|回答完毕|提问完毕)[.!?。！？]*["”’][.!?。！？]*$/i.test(
      value,
    )
  )
    return null;
  const match = (closing && value.match(questionEnd)) || value.match(endPhrase);
  if (!match) return;
  const prefix = value.slice(0, match.index).trimEnd();
  const clause = prefix.split(/[.!?。！？]/).at(-1) ?? '';
  if (
    /\b(?:said|asked|told|says?|quote|phrase|command)\b(?:[,: ]+(?:please|that|me|them|the user|to)){0,3}[,: ]*$|(?:说|问|指令|口令)[，： ]*$/i.test(
      clause,
    )
  )
    return null;
  if (
    !/^[.?!。！？]/.test(match[0]) &&
    /\b(?:to|would|should|can|will|may|could|must|might|when i|if i|how i|don['’]?t|doesn['’]?t|didn['’]?t|isn['’]?t|won['’]?t|can['’]?t|cannot|not|never|no)(?: (?:just|automatically|actually|yet|really))?$|(?:需要|可以|应该|如何|怎么|要求|点击|自动|不要|不能|不应|别|没有|还没)$/i.test(
      clause,
    )
  )
    return null;
  return (prefix + (/^[.?!。！？]/.test(match[0]) ? match[0][0] : '')).trim();
}

export function withoutEndPhrase(draft: string, closing = false) {
  return endCommand(draft.trim(), closing) ?? draft.trim();
}

export function countdownStatus(draft: string, seconds: number, closing = false, zh = false) {
  const value = withoutEndPhrase(draft, closing);
  if (closing && doneAsking(value)) return zh ? '即将进入复盘。' : 'Finishing the interview…';
  const control = closing ? closingControl(value) : conversationRequest(value);
  if (control?.kind === 'think') return zh ? '慢慢想，草稿会保留。' : 'Take your time. Your draft will stay here.';
  if (control?.kind === 'slower' || control?.kind === 'repeat')
    return zh ? '准备重播，草稿会保留。' : 'Replaying shortly. Your draft will stay here.';
  if (control) return zh ? '正在处理你的请求，不会计为回答。' : 'Handling your request without using an attempt…';
  if (!closing && isPass(value)) return zh ? '准备跳过这道题。' : 'Moving on from this question…';
  return zh
    ? seconds + ' 秒后提交。继续说话可重新计时，停止麦克风可编辑。'
    : 'Sending in ' + seconds + 's. Keep talking to reset or stop the mic to edit.';
}

// Auto-send is opt-in. An incomplete thought, filler or empty silence should
// never start the countdown. A command can end even a short answer.
export function endDelay(text: string, mode: VoiceMode, closing = false) {
  const value = text.trim();
  if (!value || mode === 'manual') return 0;
  const command = endCommand(value, closing);
  if (command !== undefined) return command ? 500 : 0;
  if (closing ? doneAsking(value) || closingControl(value) : conversationRequest(value)) return 1300;
  // An explicit request to move on is enough. An uncertain opening such
  // as “I’m not sure” can still be the start of a substantive answer.
  if (!closing && /\b(?:skip|pass|next question|move on)\b|跳过|换一题|下一题/i.test(value) && isPass(value))
    return 1300;
  if (mode !== 'pause') return 0;
  const trailing = value.replace(/[.,?!…，。！？\s]*$/, '');
  if (
    /(?:\b(?:uh|um|erm|so|and|or|because|then|with|that|the|to|if|but|for example|for instance|such as|let me think)|然后|就是|所以|但是|因为|那个|嗯|让我想想|比如说?|例如)$/i.test(
      trailing,
    )
  )
    return 0;
  if (trailing.split(/\s+/).length < 4 && !/[\u4e00-\u9fff]{4,}/u.test(trailing)) return 0;
  return 6000;
}
