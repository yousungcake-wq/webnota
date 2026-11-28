import type { PubKey } from './ko'

export const en: Record<PubKey, string> = {
  'pub.tab': 'Publish',
  'pub.public':
    'Published pages are stored in a public repository (webnota-sites): anyone with the address can read them.',
  'pub.slug': 'Address name',
  'pub.withChildren': 'Publish sub-pages too',
  'pub.publish': 'Publish to the web',
  'pub.publishing': 'Publishing…',
  'pub.confirmTitle': 'Publish to the web',
  'pub.confirm': 'Publish “{title}” for anyone to read?',
  'pub.published': 'Published · {date}',
  'pub.open': 'Open',
  'pub.copy': 'Copy address',
  'pub.copied': 'Address copied',
  'pub.update': 'Update',
  'pub.updated': 'Published page updated',
  'pub.unpublish': 'Unpublish',
  'pub.unpublishConfirm': 'Unpublish “{title}”? Its public address stops working.',
  'pub.unpublished': 'Unpublished',
  'pub.done': 'Published. The first time it can take a minute or two to open',
  'pub.failed': 'Could not publish: {error}',
  'pub.connectFirst': 'Connect GitHub to publish to the web.',
  'pub.sitesTitle': 'Sites',
  'pub.sitesEmpty': 'Nothing published yet. Publish from a page’s Share → Publish.',
  'pub.sitesHint': 'All published pages: {url}',
  'pub.loading': 'Loading…',
}
