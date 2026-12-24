# WooCommerce plugin

`critorino/` is the plugin as a shop installs it. It creates each payment with the payments API, sends the customer to the
payment page, and changes the order when the API says the money arrived.

- **What is trusted.** A signed notice, a planned check or a customer who comes back only make the plugin ask. The order
  changes when the API, asked with the shop's own key, says so. See `includes/class-critorino-orders.php`.
- **Without a public https address** a shop cannot receive notices. Planned checks every minute do the same job.
- **No secrets.** A recovery phrase or private key pasted in the settings is refused before WordPress saves it.
- **Texts** are in English in the code and in Spanish in `es.json`. One Spanish file serves every Spanish-speaking country.
- **PHP and a little JavaScript**, because WordPress runs nothing else.

```bash
npm run woocommerce      # checks the Spanish, compiles it and writes release/critorino-woocommerce-<version>.zip
```

The version is in three places: twice in `critorino.php` and once in `readme.txt`. The script stops if they differ.

To develop, mount or link `critorino/` into a local store's `wp-content/plugins`, and point the plugin at another API with
a filter:

```php
add_filter( 'critorino_api_home', static fn() => 'http://localhost:8787' );
```
