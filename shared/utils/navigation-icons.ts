export const navigationIconNames = `
  i-lucide-activity i-lucide-alarm-clock i-lucide-archive i-lucide-arrow-left i-lucide-arrow-right
  i-lucide-arrow-up i-lucide-arrow-down i-lucide-badge-check i-lucide-banknote i-lucide-ban
  i-lucide-bell i-lucide-bell-ring i-lucide-bike i-lucide-book i-lucide-book-open
  i-lucide-bookmark i-lucide-box i-lucide-briefcase i-lucide-briefcase-business i-lucide-building
  i-lucide-building-complex i-lucide-bus i-lucide-calculator i-lucide-calendar i-lucide-calendar-days
  i-lucide-camera i-lucide-chart-area i-lucide-chart-bar i-lucide-chart-line i-lucide-chart-pie
  i-lucide-chart-no-axes-column-increasing i-lucide-check i-lucide-check-check i-lucide-circle-alert i-lucide-circle-question-mark
  i-lucide-circle-plus i-lucide-clipboard i-lucide-clipboard-check i-lucide-clipboard-list i-lucide-clock
  i-lucide-cloud i-lucide-code i-lucide-cog i-lucide-columns-2 i-lucide-contact
  i-lucide-contact-round i-lucide-credit-card i-lucide-cross i-lucide-database i-lucide-database-backup
  i-lucide-database-zap i-lucide-door-open i-lucide-download i-lucide-ellipsis i-lucide-external-link
  i-lucide-eye i-lucide-eye-off i-lucide-file i-lucide-file-check i-lucide-file-plus
  i-lucide-file-plus-2 i-lucide-file-search i-lucide-file-spreadsheet i-lucide-file-text i-lucide-files
  i-lucide-film i-lucide-filter i-lucide-fingerprint-pattern i-lucide-flag i-lucide-flask-conical
  i-lucide-folder i-lucide-folder-open i-lucide-folder-plus i-lucide-folders i-lucide-text-cursor-input
  i-lucide-forward i-lucide-gauge i-lucide-gift i-lucide-globe i-lucide-grid-2x2
  i-lucide-hammer i-lucide-hand-helping i-lucide-handshake i-lucide-hard-drive i-lucide-heart
  i-lucide-heart-pulse i-lucide-notebook i-lucide-hospital i-lucide-house i-lucide-house-plus
  i-lucide-image i-lucide-inbox i-lucide-info i-lucide-inspection-panel i-lucide-key
  i-lucide-key-round i-lucide-keyboard i-lucide-landmark i-lucide-laptop i-lucide-layers
  i-lucide-layout-dashboard i-lucide-life-buoy i-lucide-link i-lucide-list-checks i-lucide-list-filter
  i-lucide-list-indent-increase i-lucide-list-ordered i-lucide-list-plus i-lucide-list-todo i-lucide-lock
  i-lucide-lock-keyhole i-lucide-log-in i-lucide-log-out i-lucide-map i-lucide-map-pin
  i-lucide-megaphone i-lucide-menu i-lucide-message-circle i-lucide-message-square i-lucide-mic
  i-lucide-monitor i-lucide-moon i-lucide-network i-lucide-notebook-pen i-lucide-notebook-text
  i-lucide-package i-lucide-paintbrush i-lucide-panel-left i-lucide-panel-right i-lucide-panels-top-left
  i-lucide-paperclip i-lucide-pencil i-lucide-pen-line i-lucide-percent i-lucide-phone
  i-lucide-phone-call i-lucide-pie-chart i-lucide-pill i-lucide-pin i-lucide-plug
  i-lucide-printer i-lucide-puzzle i-lucide-qr-code i-lucide-receipt i-lucide-refresh-cw
  i-lucide-repeat i-lucide-rocket i-lucide-route i-lucide-ruler i-lucide-scan
  i-lucide-scan-face i-lucide-search i-lucide-send i-lucide-server i-lucide-settings
  i-lucide-settings-2 i-lucide-share i-lucide-shield i-lucide-shield-check i-lucide-shopping-bag
  i-lucide-shopping-cart i-lucide-shovel i-lucide-signal i-lucide-sliders-horizontal i-lucide-sparkles
  i-lucide-speaker i-lucide-star i-lucide-stethoscope i-lucide-sun i-lucide-table
  i-lucide-table-2 i-lucide-tag i-lucide-tags i-lucide-target i-lucide-terminal
  i-lucide-thumbs-up i-lucide-ticket i-lucide-ticket-check i-lucide-timer i-lucide-toggle-left
  i-lucide-toolbox i-lucide-trash i-lucide-trending-down i-lucide-trending-up i-lucide-truck
  i-lucide-upload i-lucide-user i-lucide-user-check i-lucide-user-cog i-lucide-user-minus
  i-lucide-user-plus i-lucide-user-round i-lucide-user-round-check i-lucide-user-round-cog i-lucide-user-round-plus
  i-lucide-user-round-search i-lucide-users i-lucide-users-round i-lucide-utensils i-lucide-wallet
  i-lucide-wand-sparkles i-lucide-wrench i-lucide-x i-lucide-circle-x
`.trim().split(/\s+/)

export const navigationIconBundleNames = navigationIconNames.map(value =>
  value.replace(/^i-/, '').replace('-', ':')
)

export const navigationIconOptions = navigationIconNames.map(value => ({
  label: value
    .replace(/^i-lucide-/, '')
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' '),
  value
}))
