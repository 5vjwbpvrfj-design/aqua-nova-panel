# AQUA NOVA

La portada (`index.html`) es el formulario público para pedir a domicilio. Los clientes no necesitan crear una cuenta; sus solicitudes deben recibirse en la bandeja privada del panel para que el personal las registre en el ERP.

El panel interno está en `Panel_pedidos.html`. El acceso solicita el correo autorizado, un código enviado por correo y Microsoft Authenticator. Las cuentas permitidas son las definidas en el cliente y en las políticas de Supabase.

Los pedidos y demás registros del ERP se guardan en Supabase, no en GitHub. La página pública solo debe tener permiso para enviar solicitudes mediante las funciones específicas de Supabase; nunca debe leer ni escribir directamente la tabla privada `AQUA_NOVA`.

`Index_aqua_nova.html` conserva una dirección alternativa para el formulario. `logo-aqua-nova.jpeg` se usa en las dos experiencias.

La base privada ya aplica Microsoft Authenticator (AAL2) a las cuentas autorizadas y mantiene las solicitudes públicas en una bandeja separada. Los archivos SQL de configuración se conservan fuera del repositorio público para no exponer la lista de correos autorizados.
