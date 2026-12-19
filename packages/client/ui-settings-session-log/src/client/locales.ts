/** Copy for the API Session-log upload preference. */
export const en = {
  title: 'Upload session log when using the official model API',
  description: 'Wish sends your session logs to DeepSeek, the model provider, with official API requests so it can improve its models.',
  saved: 'Preference saved',
  failed: 'Could not save preference',
}

/** Chinese preference copy. */
export const zh: Record<keyof typeof en, string> = {
  title: '在使用官方模型 API 时上传 Session Log',
  description: 'Wish 会随官方 API 请求把会话日志发送给模型服务商 DeepSeek，用于改进其模型。',
  saved: '设置已保存',
  failed: '无法保存设置',
}

/** Japanese copy, checked against the English keys. */
export const ja = {
  'title': '公式モデル API 使用時にセッションログをアップロード',
  'description': 'Wish は公式 API リクエストとともにセッションログをモデル提供元の DeepSeek に送信し、モデルの改善に役立てます。',
  'saved': '設定を保存しました',
  'failed': '設定を保存できませんでした',
} satisfies Record<keyof typeof en, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  title: 'Cargar registro de sesión cuando utilice el modelo oficial API',
  description: 'Wish envía tus registros de sesión a DeepSeek, el proveedor del modelo, junto con las solicitudes a la API oficial para que mejore sus modelos.',
  saved: 'Preferencia guardada',
  failed: 'No se pudo guardar la preferencia',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  title: "Téléchargez le journal de session lors de l'utilisation du modèle officiel API",
  description: 'Wish envoie vos journaux de session à DeepSeek, le fournisseur du modèle, avec les requêtes à l’API officielle afin qu’il améliore ses modèles.',
  saved: 'Préférence enregistrée',
  failed: "Impossible d'enregistrer la préférence",
} satisfies Record<keyof typeof en, string>

/** German dictionary, checked against the English keys. */
export const de = {
  title: 'Laden Sie das Sitzungsprotokoll hoch, wenn Sie das offizielle Modell API verwenden',
  description: 'Wish sendet Ihre Sitzungsprotokolle mit Anfragen an die offizielle API an DeepSeek, den Modellanbieter, damit er seine Modelle verbessern kann.',
  saved: 'Präferenz gespeichert',
  failed: 'Präferenz konnte nicht gespeichert werden',
} satisfies Record<keyof typeof en, string>

/** Russian dictionary, checked against the English keys. */
export const ru = {
  title: 'Загрузить журнал сеансов при использовании официальной модели API',
  description: 'Wish отправляет журналы сеансов поставщику модели DeepSeek вместе с запросами к официальному API, чтобы он улучшал свои модели.',
  saved: 'Предпочтение сохранено.',
  failed: 'Не удалось сохранить предпочтения.',
} satisfies Record<keyof typeof en, string>

/** Portuguese dictionary, checked against the English keys. */
export const pt = {
  title: 'Carregar log de sessão ao usar o modelo oficial API',
  description: 'O Wish envia seus registros de sessão para a DeepSeek, provedora do modelo, com as solicitações à API oficial para que ela melhore seus modelos.',
  saved: 'Preferência salva',
  failed: 'Não foi possível salvar a preferência',
} satisfies Record<keyof typeof en, string>
