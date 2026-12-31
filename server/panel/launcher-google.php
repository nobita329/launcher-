<?php

/*
 * Google in the launcher, the part of the panel.
 *
 * Google lets nobody sign in inside another program. The launcher therefore opens the page of Google in the browser of the
 * player. Google sends that browser back to the panel, and the panel has to send the answer on to the launcher, which waits
 * on the same computer (127.0.0.1). This small change teaches the panel to do that. Everything else stays as it is: who may
 * come in is decided by the panel alone, and the answer is worth nothing without the cookie that only the launcher has.
 *
 *   php launcher-google.php /var/www/pterodactyl          puts it in
 *   php launcher-google.php /var/www/pterodactyl --undo   takes it out again
 *
 * It needs the theme with "Social Login". After an update of the theme it has to be run once more.
 */

const CHANGES = [
    'app/Services/SocialLogin/SocialLogin.php' => [
        [
            'public function start(string $id, ?int $user = null): string',
            'public function start(string $id, ?int $user = null, mixed $launcher = null): string',
        ],
        [
            "'state' => Str::random(40), 'code' => Str::random(64)",
            "'state' => \$this->mark(\$launcher) . Str::random(40), 'code' => Str::random(64)",
        ],
        [
            "    /**\n     * Somebody came back from a provider. Every attempt works once, only for the browser that began it.",
            <<<'PHP'
                /** The launcher names the port at which it waits on the computer of the player. It stands in front of the state. */
                private function mark(mixed $port): string
                {
                    return is_int($port) && $port >= 1024 && $port <= 65535 ? "L$port." : '';
                }

                /**
                 * The browser came back from a sign-in that the launcher began: where the answer goes, or null when it belongs here.
                 * It only ever leads to the computer of the one who asks, and only the launcher there has the cookie that fits to it.
                 */
                public function launcher(Request $request): ?string
                {
                    $state = $request->query('state');
                    if (!is_string($state) || !preg_match('/^L(\d{4,5})\.[A-Za-z0-9]{40}$/D', $state, $found) || $this->mark((int) $found[1]) === '') {
                        return null;
                    }
                    $flow = json_decode((string) (is_string($cookie = $request->cookie(self::FLOW)) ? $cookie : ''), true);
                    if (is_array($flow) && hash_equals((string) ($flow['state'] ?? ''), $state)) {
                        return null;
                    }

                    return "http://127.0.0.1:{$found[1]}/?" . http_build_query(array_filter(['code' => $request->query('code'), 'error' => $request->query('error'), 'state' => $state], 'is_string'), '', '&', PHP_QUERY_RFC3986);
                }

                /**
                 * Somebody came back from a provider. Every attempt works once, only for the browser that began it.
            PHP,
        ],
        [
            "            'on' => \$open->isNotEmpty(),\n",
            "            'on' => \$open->isNotEmpty(),\n            'launcher' => true,\n",
        ],
    ],
    'app/Http/Controllers/Auth/SocialLoginController.php' => [
        [
            "public function start(string \$provider): JsonResponse",
            "public function start(Request \$request, string \$provider): JsonResponse",
        ],
        [
            "\$this->social->start(\$provider)]",
            "\$this->social->start(\$provider, null, \$request->input('launcher'))]",
        ],
        [
            "    public function callback(Request \$request, string \$provider): RedirectResponse\n    {\n",
            "    public function callback(Request \$request, string \$provider): RedirectResponse\n    {\n        // Begun in the launcher: the answer goes there\n        if (\$launcher = \$this->social->launcher(\$request)) {\n            return redirect()->away(\$launcher);\n        }\n",
        ],
    ],
    'app/Http/Controllers/Api/Client/SocialController.php' => [
        [
            "\$this->social->start(\$provider, \$request->user()->id)]",
            "\$this->social->start(\$provider, \$request->user()->id, \$request->input('launcher'))]",
        ],
    ],
];

function stop(string $why): never
{
    fwrite(STDERR, $why . "\nNothing was changed.\n");
    exit(1);
}

$undo = in_array('--undo', $argv, true);
$panel = rtrim(array_values(array_filter(array_slice($argv, 1), fn (string $x) => $x !== '--undo'))[0] ?? '/var/www/pterodactyl', '/');
if (!is_file("$panel/artisan")) {
    stop("There is no panel in $panel. Write its folder behind the name of this script.");
}

// First everything is worked out and checked, and only then written
$ready = [];
foreach (CHANGES as $file => $changes) {
    $old = is_file("$panel/$file") ? (string) file_get_contents("$panel/$file") : stop("$file is missing. This needs the theme with Social Login.");
    $windows = str_contains($old, "\r\n");
    $text = str_replace("\r\n", "\n", $old);
    foreach ($changes as [$plain, $ours]) {
        [$from, $to] = $undo ? [$ours, $plain] : [$plain, $ours];
        // One of the two may stand inside the other, so the longer one is looked for first
        $done = strlen($to) > strlen($from) ? substr_count($text, $to) === 1 : substr_count($text, $from) === 0 && substr_count($text, $to) === 1;
        if ($done) {
            continue;
        }
        if (substr_count($text, $from) !== 1) {
            stop("$file looks different from what this script knows. The theme may be newer.");
        }
        $text = str_replace($from, $to, $text);
    }
    $new = $windows ? str_replace("\n", "\r\n", $text) : $text;
    if ($new === $old) {
        continue;
    }
    try {
        token_get_all($new, TOKEN_PARSE);
    } catch (ParseError $error) {
        stop("$file would no longer be right: {$error->getMessage()}");
    }
    is_writable("$panel/$file") || stop("$file cannot be written. Run this as the user who owns the panel, or as root.");
    $ready[$file] = [$old, $new];
}

$written = [];
foreach ($ready as $file => [$old, $new]) {
    // Written into the same file, so that its owner and its rights stay
    $written[$file] = $old;
    if (file_put_contents("$panel/$file", $new) !== strlen($new)) {
        foreach ($written as $back => $before) {
            file_put_contents("$panel/$back", $before);
        }
        stop("$file could not be written.");
    }
    echo ($undo ? 'taken out of ' : 'put into ') . "$file\n";
}
echo $ready ? "Done.\n" : ($undo ? "It was not there.\n" : "It is there already.\n");
