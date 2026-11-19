// Config plugin: tira o `aps-environment` que o plugin do expo-notifications
// acrescenta SEMPRE às entitlements do iOS (e com "development" por omissão,
// mesmo sem estar na lista de plugins — o Expo aplica-o sozinho).
//
// A WrapSheet só usa notificações LOCAIS (o lembrete diário, agendado no
// próprio aparelho). As locais não precisam de push remoto nem da capability
// "Push Notifications" no App ID; com o aps-environment, a EAS ia ligar essa
// capability e refazer o perfil de distribuição por nada. Sem ele fica tudo
// como estava na 1.2.x. (A Apple pode mandar o aviso ITMS-90078 "Missing Push
// Notification Entitlement" ao receber a build — é só um aviso, não bloqueia.)
//
// Tem de vir ANTES de "expo-notifications" na lista de plugins do app.json:
// cada mod corre a sua ação e só DEPOIS passa aos plugins aplicados antes
// dele, por isso o primeiro da lista é o último a mexer no ficheiro (testado:
// depois de "expo-notifications" o aps-environment continuava lá).
// Confirmar: `npx expo config --type introspect` → ios.entitlements sem aps-environment.
const { withEntitlementsPlist } = require("expo/config-plugins");

module.exports = function withSemPushRemoto(config) {
  return withEntitlementsPlist(config, (c) => {
    delete c.modResults["aps-environment"];
    return c;
  });
};
