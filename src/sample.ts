/** A small made-up server with a few typical problems, for the "Try a sample" button. */
import type { InputFile } from './scan.ts';

const files: Record<string, string | null> = {
  'server.cfg': `endpoint_add_tcp "0.0.0.0:30120"
endpoint_add_udp "0.0.0.0:30120"

ensure mapmanager
ensure chat
ensure fishing
ensure es_extended
ensure oxmysql
ensure hud
ensure garage
ensure fishing

sv_hostname "Sample RP"
`,
  // es_extended stand-in (only its manifest matters here)
  'resources/[core]/es_extended/fxmanifest.lua': `fx_version 'cerulean'
game 'gta5'
dependency 'oxmysql'
server_scripts { 'server/main.lua' }
`,
  'resources/[core]/es_extended/server/main.lua': `ESX = {}\n`,
  'resources/[core]/oxmysql/fxmanifest.lua': `fx_version 'cerulean'
game 'gta5'
server_script 'dist/build.js'
`,
  'resources/[core]/oxmysql/dist/build.js': null,
  // Fishing job: pays whatever amount the client sends.
  'resources/[jobs]/fishing/fxmanifest.lua': `fx_version 'cerulean'
game 'gta5'
dependency 'es_extended'
client_script 'client.lua'
server_script 'server.lua'
`,
  'resources/[jobs]/fishing/client.lua': `RegisterCommand('sellfish', function(_, args)
    TriggerServerEvent('fishing:sell', tonumber(args[1]) or 1)
end)
`,
  'resources/[jobs]/fishing/server.lua': `ESX = exports['es_extended']:getSharedObject()

-- the client decides how much money it gets
RegisterNetEvent('fishing:sell', function(amount)
    local xPlayer = ESX.GetPlayerFromId(source)
    xPlayer.removeInventoryItem('fish', amount)
    xPlayer.addMoney(amount * 25)
end)

-- the client picks who gets paid
RegisterNetEvent('fishing:bonus', function(target, money)
    local xTarget = ESX.GetPlayerFromId(target)
    xTarget.addAccountMoney('bank', money)
end)
`,
  // HUD: manifest typo and a missing UI file.
  'resources/[ui]/hud/fxmanifest.lua': `fx_version 'cerulean'
game 'gta5'
ui_page 'html/index.html'
client_scrpts { 'client.lua' }
files { 'html/index.html', 'html/style.css' }
`,
  'resources/[ui]/hud/client.lua': `CreateThread(function() end)\n`,
  'resources/[ui]/hud/html/style.css': null,
  // Garage: no fx_version, depends on a resource that is not installed.
  'resources/[jobs]/garage/fxmanifest.lua': `game 'gta5'
dependency 'qb-core'
server_script 'server.lua'
`,
  'resources/[jobs]/garage/server.lua': `RegisterNetEvent('garage:park', function(plate)
    local src = source
    print(('player %s parked %s'):format(src, plate))
end)
`,
};

export function sampleFiles(): InputFile[] {
  return Object.entries(files).map(([path, content]) => ({ path, content, size: content?.length ?? 1024 }));
}
