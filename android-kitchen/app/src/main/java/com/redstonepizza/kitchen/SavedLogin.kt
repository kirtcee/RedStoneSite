package com.redstonepizza.kitchen

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

// The kitchen password, remembered on this tablet so staff don't type it
// every time. It's encrypted with a key that lives in Android's secure key
// store (it can't be copied off the tablet), and kept in the app's private
// storage. Uninstalling the app or "Forget saved password" removes it.
object SavedLogin {
    private const val ALIAS = "redstone-kitchen-login"
    private const val PREF = "savedLogin"

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    private fun sp(c: Context) = c.getSharedPreferences("kitchen", Context.MODE_PRIVATE)

    fun save(c: Context, password: String) {
        if (password.isEmpty()) return forget(c)
        try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key())
            val sealed = cipher.iv + cipher.doFinal(password.toByteArray(Charsets.UTF_8))
            sp(c).edit().putString(PREF, Base64.encodeToString(sealed, Base64.NO_WRAP)).apply()
        } catch (_: Exception) {
            forget(c)
        }
    }

    fun load(c: Context): String {
        val stored = sp(c).getString(PREF, null) ?: return ""
        return try {
            val sealed = Base64.decode(stored, Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, 12))
            String(cipher.doFinal(sealed, 12, sealed.size - 12), Charsets.UTF_8)
        } catch (_: Exception) {
            forget(c)
            ""
        }
    }

    fun has(c: Context) = sp(c).contains(PREF)

    fun forget(c: Context) = sp(c).edit().remove(PREF).apply()
}
