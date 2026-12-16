# Mis gastos

PWA en español para organizar cuentas y registrar gastos, ingresos y transferencias. El saldo se calcula desde el saldo inicial de cada cuenta más los ingresos/transferencias recibidos y menos los gastos/transferencias enviados. La deuda se muestra como saldo negativo: un gasto o transferencia enviada desde ella aumenta lo adeudado; recibir un ingreso o transferencia reduce la deuda.

Al iniciar sin datos se crean cuatro cuentas: `Cuenta diaria`, `Fondo de emergencia`, `Ahorro` y `Deuda de tarjeta`. Sus saldos iniciales parten en cero. Al añadir cuentas se elige `Ahorro` o `Deuda`: las deudas se muestran en rojo y con saldo negativo. En equipos que ya tenían cuentas antiguas, se renombran las equivalentes y se retiran solo las cuentas predeterminadas vacías; las cuentas con saldo o movimientos se conservan para no perder historial. Las categorías vienen agrupadas en `Gastos fijos`, `Gastos necesarios` y `Gustos`, con las subcategorías solicitadas. El resumen mensual agrupa los gastos por principal y subcategoría, sin listar cada compra.

Los ingresos tienen categorías `Salario`, `Bonos` y `Pagos`; las transferencias no usan categoría. La pestaña `Distribución` guarda un salario y una guía de importes por cuenta. Se puede editar cada asignación por importe o porcentaje; `Cuenta diaria` recibe el restante calculado automáticamente. Este plan es informativo y no crea movimientos ni cambia los saldos.

En Inicio y Distribución, desliza una fila de cuenta hacia la izquierda para mostrar `Editar`. Desde el editor de cuenta puedes cambiar nombre y saldo inicial, o borrar una cuenta. Si tiene movimientos, la app pide confirmación y borra también esos movimientos para recalcular los saldos. `Cuenta diaria` se puede renombrar, pero no eliminar; siempre se conserva como la cuenta del restante. Las asignaciones de Distribución siguen ligadas a cada cuenta y desaparecen al eliminarla.

La versión web guarda los datos en el almacenamiento local del navegador del dispositivo. No hay cuentas, backend ni sincronización. Conservamos también el proyecto nativo SwiftUI en `Gastos.xcodeproj`.

La interfaz móvil limita los gestos de zoom para evitar ampliaciones accidentales.

## Probar en este PC o iPhone por Wi-Fi

Requiere Node.js 18 o posterior; no necesita instalar paquetes.

1. Conecta el PC y el iPhone a la misma red Wi-Fi.
2. Abre una terminal en la carpeta del proyecto y ejecuta `node server.mjs`.
3. En el navegador del PC abre `http://localhost:4173`.
4. En Safari del iPhone abre `http://IP-LOCAL-DEL-PC:4173` (la IP se obtiene con `ipconfig` en Windows).

El servidor escucha en todas las interfaces de red. Si Windows pregunta, permite Node.js en redes privadas. La dirección IP local puede cambiar al reconectarte a Wi-Fi. El acceso HTTP local sirve para previsualizar la app; para instalarla como PWA y disponer de modo offline en iOS, publícala en una dirección HTTPS:

1. Crea un repositorio en GitHub y sube los archivos del proyecto.
2. En el repositorio, abre **Settings > Pages**.
3. En **Build and deployment**, elige **Deploy from a branch**, selecciona `main` y la carpeta `/ (root)`.
4. Cuando GitHub Pages indique que el sitio está publicado, abre su dirección `https://...` en Safari en el iPhone.
5. Toca **Compartir > Añadir a pantalla de inicio**.

El almacenamiento pertenece a ese navegador/origen y dispositivo. No publiques datos personales: el repositorio solo contiene el código, pero cualquier movimiento que registres se queda en el almacenamiento local del iPhone. Si borras los datos del sitio en Safari, se eliminan también los datos de la app.

## Versión nativa

Para compilar la versión SwiftUI, abre `Gastos.xcodeproj` en Xcode sobre macOS, elige el esquema `Gastos` y ejecuta en un simulador o iPhone. Requiere iOS 17 o posterior. El workspace actual está en Windows, así que la compilación nativa debe hacerse en un Mac.