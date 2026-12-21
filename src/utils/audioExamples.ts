import { examples } from './pages.ts';

// Authored examples for the offline 31-page rehearsal only. Never used to answer live questions.
const samples: Record<number, [themeJa: string, translation: string, answer: string, answerJa: string]> =
  {
    1: [
      '音声モデル選び',
      '日英のイベントではどの音声モデルから試しますか？',
      'Start with a live speech model for two-way Q&A. Test it on the same bilingual clip to compare lag and missed words.',
      '双方向の質疑応答なら、まずリアルタイム音声モデルを試します。同じ日英の音声で遅延と聞き漏らしを比べましょう。',
    ],
    3: [
      '文字起こしと対話',
      '対話型エージェントより文字起こし専用モデルを選ぶのはどんな時ですか？',
      'Choose transcription for a searchable record. A live agent adds value when the listener needs an immediate reply.',
      '後で検索できる記録が目的なら文字起こしを選びます。すぐに応答が必要なら対話型エージェントが適しています。',
    ],
    5: [
      'ライブ翻訳',
      'What happens if a speaker switches between Japanese and English mid-sentence?',
      'Translation can lag at the switch. Test mixed-language phrases and keep the original transcript so listeners can check missed words.',
      '言語が切り替わると訳が遅れることがあります。日英が混ざった文で試し、聞き漏らしを確認できるよう原文も残しましょう。',
    ],
    8: [
      'リアルタイム字幕',
      'いつ文字起こしを字幕として表示できますか？',
      'Show partial text as provisional. Commit it when the recognizer marks it final, so corrections don’t keep rewriting the subtitles.',
      '途中の結果は暫定字幕として表示し、認識結果が確定した時点で固定すると、字幕の書き換えを減らせます。',
    ],
    9: [
      '発話の訂正',
      '話の途中で注文を変更した場合、どうやって最終注文を正しく保ちますか？',
      'Hold the order as a draft and read it back. Only submit after confirmation so the correction replaces the earlier choice.',
      '注文を下書きにして復唱し、確認後に送信します。訂正前の内容が残るのを防げます。',
    ],
    10: [
      '質問の振り分け',
      'Decisions API で音声の質問をどう振り分けますか？',
      'Transcribe and screen the question first. Score the allowed routes against its intent and defer uncertain cases for review.',
      'まず文字起こしと安全確認を行い、質問の意図に沿って候補を採点します。判断が難しいものは確認に回します。',
    ],
    11: [
      'スコアの比較',
      '二つの候補のスコアがほぼ同じ時はどうしますか？',
      'Ask for clarification when scores are close. Test ambiguous examples to set a threshold that avoids confident misrouting.',
      '僅差なら意図を確認します。曖昧な例でしきい値を調整し、誤った振り分けを減らします。',
    ],
    12: [
      '音の分類',
      'How can we distinguish animal calls from background noise?',
      'Compare the call alone, the background alone and a mixture. This reveals whether the classifier is reacting to the surroundings.',
      '鳴き声だけ、環境音だけ、両方を混ぜた音を比較し、周囲の音に反応していないか確認します。',
    ],
    14: [
      '読み上げの比較',
      '二つの音声合成モデルの品質と遅延をどう比べますか？',
      'Use the same script and device. Measure time to first sound and blind-rate the recordings to reduce preference bias.',
      '同じ原稿と端末で最初の音までの時間を測り、モデル名を伏せて音質を評価すると先入観を減らせます。',
    ],
    16: [
      '日本語の人名',
      '英文に出てくる日本語の人名の発音はどう確認しますか？',
      'Try the name in several short sentences and ask a Japanese speaker to check the reading. Context can change pronunciation.',
      '文脈で発音が変わることがあるので、複数の短い英文で試し、日本語話者に読み方を確認してもらいます。',
    ],
    17: [
      '読み上げの速度',
      'Can I adjust speaking speed in AI Studio?',
      'Try a slower delivery instruction with your chosen speech model and time the same sentence. Exact speed controls depend on the model.',
      '選んだ音声モデルにゆっくり読むよう指示し、同じ文で所要時間を比べます。速度指定の方法はモデルによります。',
    ],
    19: [
      '翻訳の中断',
      '話者が話している途中で聞き手が翻訳を中断できますか？',
      'If playback and input are separate, pause the translated audio while buffering the source. That preserves the speaker’s next words.',
      '再生と入力が別なら、翻訳音声を止めて原音の記録を続けることで、続きの発話も保持できます。',
    ],
    23: [
      '処理の中断',
      'ツールを途中で止めた時、完了した処理をどう把握しますか？',
      'Record each tool request and confirmed result separately. Check that record before retrying so a voice interruption doesn’t duplicate a completed action.',
      'ツールへの要求と完了結果を分けて記録し、再試行前に確認します。割り込みによる二重実行を防げます。',
    ],
    24: [
      '音声対話',
      'AI Studio で双方向の音声会話を試すには？',
      'Choose a live audio session, allow microphone access and ask a short question. Interrupt the reply to test turn-taking.',
      'リアルタイム音声セッションでマイクを許可し、短く質問します。返答の途中で話しかけ、会話の切り替えを確認しましょう。',
    ],
    29: [
      'ループ音源',
      '繰り返し流すイントロには短い音源と一曲全体のどちらを使いますか？',
      'Start with a short clip. Match its start and end beats so the loop can repeat without an obvious jump.',
      '短い音源から始め、最初と最後の拍を合わせると、繰り返しのつなぎ目が目立ちません。',
    ],
    30: [
      '共同選曲',
      '複数人で急な変化を避けながら曲を操作するには？',
      'Group votes over a short window and apply the leading choice at a bar boundary. This keeps the rhythm continuous.',
      '短い時間ごとに投票を集計し、小節の切れ目で最多の選択を反映すればリズムを保てます。',
    ],
  };

export function rehearsalAnswer(page: number) {
  const original = examples[page];
  const [themeJa, translation, aiInstantAnswer, aiInstantAnswerJa] = samples[page];
  const japanese = /[ぁ-んァ-ヶ]/u.test(original);
  const canonicalQuestion = japanese ? translation : original;
  return {
    themeJa,
    canonicalQuestion,
    canonicalQuestionJa: japanese ? original : translation,
    summary: canonicalQuestion,
    aiInstantAnswer,
    aiInstantAnswerJa,
  };
}
