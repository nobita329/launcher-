<?php

namespace Paymenter\Extensions\Others\RadheyLauncher;

use App\Attributes\ExtensionMeta;
use App\Classes\Extension\Extension;
use App\Helpers\ExtensionHelper;

/** Lets people sign in with Google when they open the billing page inside the launcher. */
#[ExtensionMeta(
    name: 'Radhey Launcher',
    description: 'Sign in with Google inside the launcher: the answer of Google goes to the launcher on the computer of the player.',
    version: '1.0.0',
    author: 'Radhey Host',
    url: 'https://radheyhost.in',
)]
class RadheyLauncher extends Extension
{
    public function boot()
    {
        ExtensionHelper::registerMiddleware(LauncherSignIn::class);
    }
}
