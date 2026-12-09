# Active deployment and WhatsApp refresh

The current application is https://system.ladecore.in/candelier/.
Build WordPress Plugin continues to build main and publish wordpress-plugin-dist.
Install/update that plugin through WordPress.

The plugin registers candelier_whatsapp_refresh on WordPress's hourly schedule.
It signs requests with its local configuration and calls its own API. Execution
depends on site traffic or the host's WP-Cron runner.

The former GitHub schedule contacted FTP every five minutes to read the standalone
configuration, then refreshed candelier.bizskilledu.com. It did not refresh the
WordPress site. Intermittent FTP timeouts generated repeated failure emails.
Its scheduled and post-deployment triggers have been removed.

The standalone Hostinger deployment no longer runs on main pushes. Both legacy
jobs remain available only for deliberate manual maintenance, with default-off
confirmation inputs. The old standalone production test fixtures still need
updating before a legacy deployment. Preserve the application rule requiring all
Final BOQ quantities to be issued before an item enters production.

GitHub notification preferences are unchanged. Genuine active WordPress build
failures remain visible; the obsolete jobs no longer generate automatic failures.
