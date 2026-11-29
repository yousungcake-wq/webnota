/** Publishing to the web (M9-14): lazy pieces for the share panel and Settings. */
export const loadPublishTab = () => import('./PublishTab').then((m) => ({ default: m.PublishTab }))
export const loadSitesCard = () => import('./SitesCard')
export const loadAutoUpdate = () => import('./autoUpdate')
