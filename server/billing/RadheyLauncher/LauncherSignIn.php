<?php

namespace Paymenter\Extensions\Others\RadheyLauncher;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Response;

/**
 * Google lets nobody sign in inside another program. The launcher therefore opens the page of Google in the browser of the
 * player, and waits on the same computer (127.0.0.1) for the answer.
 *
 * On the way out the port of the launcher is written in front of the state. On the way back a browser that did not begin the
 * sign-in itself is sent on to that port. Who may come in is still decided by Paymenter alone, and the answer is worth nothing
 * without the session that only the launcher has.
 */
class LauncherSignIn
{
    public function handle(Request $request, Closure $next): Response
    {
        if (!$request->isMethod('GET') || !preg_match('#^oauth/(?:google|discord|github)(/callback)?$#D', $request->path(), $way)) {
            return $next($request);
        }
        if (isset($way[1])) {
            $launcher = $this->back($request);

            return $launcher ? new RedirectResponse($launcher) : $next($request);
        }

        $port = $request->query('launcher');
        $answer = $next($request);

        return is_string($port) && $this->good($port) ? $this->out($request, $answer, $port) : $answer;
    }

    private function good(string $port): bool
    {
        return (bool) preg_match('/^\d{4,5}$/D', $port) && (int) $port >= 1024 && (int) $port <= 65535;
    }

    /** Off to the provider: the state in the session and the one in the address both get the port */
    private function out(Request $request, Response $answer, string $port): Response
    {
        $state = $request->session()->get('state');
        if (!$answer instanceof RedirectResponse || !is_string($state) || $state === '') {
            return $answer;
        }
        [$address, $query] = array_pad(explode('?', $answer->getTargetUrl(), 2), 2, '');
        parse_str($query, $found);
        // Somebody who is signed in already is only sent home
        if (($found['state'] ?? null) !== $state) {
            return $answer;
        }
        $found['state'] = "L$port.$state";
        $request->session()->put('state', $found['state']);

        return $answer->setTargetUrl($address . '?' . http_build_query($found, '', '&', PHP_QUERY_RFC3986));
    }

    /** Back from the provider: where the launcher waits, or null when the sign-in was begun in this browser */
    private function back(Request $request): ?string
    {
        $state = $request->query('state');
        if (!is_string($state) || !preg_match('/^L(\d{4,5})\.[A-Za-z0-9]{40}$/D', $state, $found) || !$this->good($found[1])) {
            return null;
        }
        $mine = $request->session()->get('state');
        if (is_string($mine) && hash_equals($mine, $state)) {
            return null;
        }

        return "http://127.0.0.1:{$found[1]}/?" . http_build_query(array_filter(['code' => $request->query('code'), 'error' => $request->query('error'), 'state' => $state], 'is_string'), '', '&', PHP_QUERY_RFC3986);
    }
}
